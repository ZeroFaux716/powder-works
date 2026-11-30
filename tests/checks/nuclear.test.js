// Runaway chain reactions: neutrons past the followable limit count for more, so a supercritical core keeps
// speeding up until it flashes to vapour and blows itself apart; a small lump just fizzles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, ID, run } from './helpers.js';
import { G, st, type } from '../../src/sim/grid.js';
import { P } from '../../src/sim/flow.js';
import { MAXN, flux } from '../../src/sim/neutrons.js';

const core = size => {
  Sim.loadPreset('blank');
  Sim.fill(120 - size / 2, 128 - size, 120 + size / 2, 128, 'Pu');
  Sim.emit(120, 128 - size / 2, true);
};
const fuel = () => { let n = 0, gas = 0; for (let i = 0; i < st.length; i++) if (type[i] === ID.Pu && st[i]) { n++; if (st[i] === Sim.GAS) gas++; } return { n, gas }; };

test('a big plutonium core runs past the neutron limit, keeps counting, and blows itself apart', () => {
  core(30);
  let peakReal = 0, peakP = 0, sawK = 0;
  for (let f = 0; f < 150; f++) {
    run(1);
    peakReal = Math.max(peakReal, G.nCount * G.nW);
    assert.ok(G.nCount <= MAXN);
    if (f > 20 && f < 40) sawK = Math.max(sawK, flux.born / flux.lost);
    for (let i = 0; i < P.length; i++) if (P[i] > peakP) peakP = P[i];
  }
  const f = fuel();
  assert.ok(peakReal > 30000, 'real neutrons went far past what is followed: ' + Math.round(peakReal));
  assert.ok(sawK > 1.5, 'the reading said supercritical early on: k ' + sawK.toFixed(2));
  assert.ok(peakP > 20, 'a blast: peak pressure ' + peakP.toFixed(1) + ' atm');
  assert.ok(f.gas > f.n / 2, 'most of the core flashed to vapour: ' + f.gas + ' of ' + f.n);
});

test('a small plutonium lump fizzles: no blast, and its neutrons die out', () => {
  core(8);
  let peakP = 0;
  for (let f = 0; f < 240; f++) { run(1); for (let i = 0; i < P.length; i++) if (P[i] > peakP) peakP = P[i]; }
  assert.ok(peakP < 1.5, 'no blast: ' + peakP.toFixed(2));
  assert.equal(fuel().gas, 0);
  assert.ok(G.nW === 1 && G.nCount < 30, G.nCount + ' neutrons left');
});

test('dropping or splitting neutrons keeps the real number right on average', () => {
  Sim.loadPreset('blank');
  // neutrons flying through empty space are never absorbed, so only the dropping and splitting change them
  const total = () => G.nCount * G.nW;
  for (let k = 0; k < 4000; k++) Sim.emit(120, 75, true);
  const before = total();
  run(1);
  assert.ok(G.nW === 2 && Math.abs(total() - before) / before < 0.06, 'dropped half, each counts double: ' + G.nCount + ' x ' + G.nW);
  Sim.loadPreset('blank');
  assert.equal(G.nW, 1, 'a new bench starts again at one each');
});
