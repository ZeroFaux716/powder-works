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
