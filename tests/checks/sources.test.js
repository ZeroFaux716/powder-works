// Sources and drains: a source keeps making a material, a drain takes it away, and wiring either into a
// circuit makes it run only while the circuit is live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, run, ID } from './helpers.js';
import { st, type, fan, dmat, dcount, dset, DRAIN_GAS, SWITCH } from '../../src/sim/grid.js';

const count = id => { let n = 0; for (let i = 0; i < st.length; i++) if (st[i] && type[i] === id) n++; return n; };
const drained = () => { let n = 0; for (let i = 0; i < dcount.length; i++) n += dcount[i]; return n; };

test('a source learns what touches it, and with a drain downstream makes a steady river', () => {
  Sim.loadPreset('blank');
  Sim.fill(0, 110, Sim.W - 1, 112, 'Fe');
  for (let y = 100; y < 104; y++) for (let x = 25; x < 29; x++) Sim.paint(x, y, 'source', 0);
  Sim.fill(26, 98, 27, 98, 'water');
  for (let y = 104; y < 110; y++) for (let x = 210; x < 214; x++) Sim.paint(x, y, 'drain', 0);
  run(60);
  assert.equal(dmat[100 * Sim.W + 25], ID.water, 'it learnt water');
  run(840);
  const w1 = count(ID.water), d1 = drained();
  run(300);
  const w2 = count(ID.water), d2 = drained();
  assert.ok(d2 - d1 > 150, 'the drain keeps taking water: ' + (d2 - d1));
  assert.ok(Math.abs(w2 - w1) < 0.1 * w1, 'the river holds steady: ' + w1 + ' -> ' + w2);
});

test('a source wired to a switch runs only while it is on, at the temperature it is set to', () => {
  Sim.loadPreset('blank');
  const cells = [];
  for (let x = 100; x < 104; x++) { Sim.paint(x, 40, 'source', 0, 50); cells.push(40 * Sim.W + x); }
  Sim.paint(104, 40, 'wire', 0); Sim.paint(105, 40, 'switch', 0, 0);
  Sim.setSource(cells, ID.sand, 300);
  run(60);
  assert.equal(count(ID.sand), 0, 'switched off: nothing');
  for (let i = 0; i < fan.length; i++) if (fan[i] === SWITCH) dset[i] = 1;
  run(10);
  assert.ok(count(ID.sand) > 5, 'switched on: sand');
  let hot = false; for (let i = 0; i < st.length; i++) if (type[i] === ID.sand && st[i] && Sim.temp[i] > 200) hot = true;
  assert.ok(hot, 'made hot');
});

test('a gas drain takes gas and leaves water alone; cutting and pasting keeps what a source makes', () => {
  Sim.loadPreset('blank');
  Sim.fill(100, 60, 120, 80, 'water');
  for (let x = 100; x <= 120; x++) Sim.paint(x, 81, 'drain', 0, DRAIN_GAS);
  Sim.fill(100, 40, 120, 59, 'H');
  const w0 = count(ID.water);
  run(60);
  assert.equal(count(ID.water), w0);
  Sim.loadPreset('blank');
  Sim.fill(100, 30, 120, 50, 'H');
  for (let x = 100; x <= 120; x++) Sim.paint(x, 29, 'drain', 0, DRAIN_GAS);
  run(240);
  assert.ok(count(ID.H) < 50 && drained() > 300, 'hydrogen rising into it is taken: ' + count(ID.H) + ' left');
  Sim.loadPreset('blank');
  const c = []; for (let x = 50; x < 54; x++) { Sim.paint(x, 50, 'source', 0); c.push(50 * Sim.W + x); }
  Sim.setSource(c, ID.Hg, 20);
  Sim.pasteClip(Sim.cutRegion(48, 48, 56, 52), 150, 48);
  assert.equal(dmat[50 * Sim.W + 50], 0);
  assert.equal(dmat[50 * Sim.W + 152], ID.Hg);
});
