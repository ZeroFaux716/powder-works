// Collision layers: parts hit each other only if they share a layer; joints, the bench and loose material
// still act on every part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, run, V, S, ID } from './helpers.js';

function drop(plankLayers, blockLayers) {
  Sim.loadPreset('blank');
  const plank = Sim.makePart(Sim.cellsRect(80, 80, 160, 83), ID.Fe);
  Sim.makeJoint('weld', plank, null, V(81 * S, 81.5 * S));
  const blk = Sim.makePart(Sim.cellsRect(115, 50, 125, 60), ID.Fe);
  Sim.setLayers(plank, plankLayers); Sim.setLayers(blk, blockLayers);
  return blk;
}

test('a block rests on a plank on its layer and falls through one on another', () => {
  let blk = drop(1, 1); run(120);
  assert.ok(blk.b.getPosition().y / S < 80, 'same layer: it rests on the plank');
  blk = drop(1, 2); run(120);
  assert.ok(blk.b.getPosition().y / S > 120, 'different layers: it falls through to the floor');
  blk = drop(1 | 4, 4); run(120);
  assert.ok(blk.b.getPosition().y / S < 80, 'sharing one of several layers is enough');
});

test('layers are kept through a rewind and a paste, and loose material holds up parts on any layer', () => {
  const blk = drop(1, 2);
  const snap = Sim.snapshot(); Sim.restore(snap);
  assert.deepEqual([...Sim.bodies.values()].map(r => r.layers).sort(), [1, 2]);
  Sim.pasteClip(Sim.copyRegion(110, 45, 130, 65), 30, 20);
  assert.deepEqual([...Sim.bodies.values()].map(r => r.layers).sort(), [1, 2, 2]);
  // loose material still holds up a part whatever its layers: a block lands on a sand bed the same way on A and B
  const land = layers => {
    Sim.loadPreset('blank');
    Sim.fill(60, 110, 180, 140, 'sand');
    const b = Sim.makePart(Sim.cellsRect(110, 80, 125, 90), ID.Fe);
    Sim.setLayers(b, layers);
    run(150);
    return b.b.getPosition().y / S;
  };
  const yA = land(1), yB = land(2);
  assert.ok(yA < 110 && Math.abs(yA - yB) < 1.5, 'rests on the sand on A (' + yA.toFixed(1) + ') and on B (' + yB.toFixed(1) + ')');
});
