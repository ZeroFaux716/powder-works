// Compound properties: handbook values where known (tools/gen_cpd.py), sensible estimates for the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from './helpers.js';
import { MATS } from '../../src/sim/materials.js';
import { stateAt } from '../../src/sim/tables.js';
import { GAS, LIQUID } from '../../src/sim/constants.js';
import { CPD_DATA } from '../../src/sim/cpd.gen.js';

const cpd = f => MATS.find(m => m.made && m.made.plain === f);

test('compounds are in the state they really are at room temperature', () => {
  void Sim;
  for (const f of ['HI', 'BF3', 'BCl3', 'CO2', 'H2S', 'NH3', 'CH4']) assert.equal(stateAt(cpd(f), 21), GAS, f + ' is a gas');
  for (const f of ['TiCl4', 'BBr3', 'CCl4']) assert.equal(stateAt(cpd(f), 21), LIQUID, f + ' is a liquid');
  for (const f of ['B2O3', 'MgH2', 'LiF', 'SiC']) { const s = stateAt(cpd(f), 21); assert.ok(s !== GAS && s !== LIQUID, f + ' is a solid'); }
  assert.equal(cpd('B2O3').melt, 450);
  assert.equal(cpd('LiF').melt, 848);
});

test('every compound melts below where it boils, and every one has data', () => {
  const made = MATS.filter(m => m.made && m.made.A);
  for (const m of made) {
    assert.ok(m.melt < m.boil, m.made.plain + ': melts ' + m.melt + ', boils ' + m.boil);
    assert.ok(CPD_DATA[m.made.plain], m.made.plain + ' is in the table');
    assert.ok(m.dens > 0.3 && m.dens < 20, m.made.plain + ' density ' + m.dens);
  }
});

test('hydrides hold together when warm and give off hydrogen when hot, near their real temperatures', async () => {
  const { ENERGY } = await import('../../src/sim/energy.js');
  const { run } = await import('./helpers.js');
  const { st, type } = await import('../../src/sim/grid.js');
  const { temp } = await import('../../src/sim/flow.js');
  const { ID } = await import('../../src/sim/materials.js');
  // (real: sodium hydride about 425 °C, magnesium hydride about 290 °C)
  assert.ok(Math.abs(ENERGY[cpd('NaH').id].unstableAbove - 425) <= 100);
  assert.ok(Math.abs(ENERGY[cpd('MgH2').id].unstableAbove - 290) <= 100);
  // a block held at a temperature for two seconds: how much hydride is left (the hydrogen it gives off
  // burns in the air to water while it is hot)
  const left = T => {
    Sim.loadPreset('blank');
    Sim.fill(110, 120, 130, 140, 'cpd_NaH');
    for (let f = 0; f < 120; f++) { for (let i = 0; i < st.length; i++) if (type[i] === cpd('NaH').id) temp[i] = T; run(1); }
    let n = 0; for (let i = 0; i < st.length; i++) if (st[i] && type[i] === cpd('NaH').id) n++;
    return n;
  };
  assert.ok(left(250) > 430, 'warm: it holds together');
  assert.ok(left(650) < 50, 'hot: it falls apart into sodium and hydrogen');
  void ID;
});
