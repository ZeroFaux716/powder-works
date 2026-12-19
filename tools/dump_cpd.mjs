// Lists the compounds the game makes from pairs of elements, with what the estimate needs, for gen_cpd.py.
// Usage: node tools/dump_cpd.mjs > tools/cpd_list.json
import '../src/sim/index.js';
import { MATS, ID } from '../src/sim/materials.js';
import { AMASS, ENEG, NEG_STATE } from '../src/sim/chemdata.js';
const out = [];
for (const m of MATS) {
  const p = m.made;
  if (!p || !p.A) continue;   // (hydroxides are made by hand)
  const qB = NEG_STATE[p.B], qA = p.y * qB / p.x;
  const A = MATS[ID[p.A]], B = MATS[ID[p.B]];
  out.push({ plain: p.plain, A: p.A, B: p.B, x: p.x, y: p.y, qA, qB, kind: p.kind, dX: Math.round(p.dX * 1000) / 1000,
    mass: Math.round((AMASS[p.A] * p.x + AMASS[p.B] * p.y) * 100) / 100, famA: A.family, famB: B.family, densA: A.dens,
    enA: ENEG[p.A], enB: ENEG[p.B], melt: m.melt, boil: m.boil, dens: m.dens });
}
console.log(JSON.stringify(out, null, 0));
// and each element's own properties, which the estimate learns from
import { writeFileSync } from 'node:fs';
const el = {};
for (const m of MATS) if (m.z && m.z <= 118) el[m.key] = { z: m.z, melt: m.melt, boil: m.boil, dens: m.dens, fam: m.family };
writeFileSync(new URL('./elements_props.json', import.meta.url), JSON.stringify(el));
