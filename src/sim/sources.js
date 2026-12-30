// Sources and drains, as Powder Toy's clone and void.
// A source keeps making a material in its cells: one set in its panel, or else the first thing that touches it.
// A drain takes away what reaches it: everything loose, or only gases, liquids or powders, or parts as well.
// Either runs all the time unless it is wired into a circuit; then it runs only while the circuit is live.
import { AMBIENT, GAS, H, N, NONE, P0, PART, POWDER, LIQUID, SOL, STATIC, W } from './constants.js';
import { MATS } from './materials.js';
import { FIRE, stateAt } from './tables.js';
import { CABLE, CONTACT, DRAIN, DRAIN_ALL, DRAIN_GAS, DRAIN_LIQUID, DRAIN_POWDER, G, Pref, SOURCE, aux, bid, bodies, clearCell, dcount, dmat, dset, dtemp, eseen, fan, lat, life, st, sx, taken, type } from './grid.js';
import { P, temp } from './flow.js';
import { egen } from './electrics.js';
import { removeBody } from './parts.js';
import { emitOne } from './neutrons.js';

const seen = new Uint32Array(N), group = new Int32Array(N);
let sgen = 0, any = true;
const NB8 = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1];

// Set what a source makes (and at what temperature, else room temperature); matId 0 makes it learn again
export function setSource(cells, matId, T) {
  for (const c of cells) { dmat[c] = matId; dtemp[c] = Math.round(T === undefined ? AMBIENT : T); }
  any = true;
}
// a new source or drain was painted, or a bench loaded: look again (no need to scan the bench every frame otherwise)
export function devicesChanged() { any = true; }

export function runSources() {
  if (!any) return;
  any = false;
  sgen++;
  for (let i = 0; i < N; i++) {
    const f = fan[i];
    if ((f !== SOURCE && f !== DRAIN) || seen[i] === sgen) continue;
    any = true;
    // the device: every touching cell of the same kind
    let n = 0, wired = false, live = false;
    group[n++] = i; seen[i] = sgen;
    for (let h = 0; h < n; h++) {
      const c = group[h], x = c % W;
      if (eseen[c] === egen) live = true;
      for (let k = 0; k < 8; k++) {
        const q = c + NB8[k];
        if (q < 0 || q >= N || Math.abs((q % W) - x) > 1) continue;
        if (fan[q] === f) { if (seen[q] !== sgen) { seen[q] = sgen; group[n++] = q; } }
        else if (fan[q] >= CONTACT && fan[q] < CABLE) wired = true;
      }
    }
    if (wired && !live) continue;
    if (f === SOURCE) runSource(n); else runDrain(n);
  }
}

function runSource(n) {
  let m = 0, T = AMBIENT;
  for (let h = 0; h < n; h++) if (dmat[group[h]]) { m = dmat[group[h]]; T = dtemp[group[h]]; break; }
  if (!m) {
    // not learnt yet: the first thing in it or touching it
    for (let h = 0; h < n && !m; h++) {
      const c = group[h], x = c % W;
      for (const q of [c, c - W, c + W, c - 1, c + 1]) {
        if (q < 0 || q >= N || Math.abs((q % W) - x) > 1) continue;
        if (st[q] !== NONE && st[q] !== PART && type[q] !== FIRE && fan[q] !== SOURCE && fan[q] !== DRAIN) { m = type[q]; T = Math.round(temp[q]); break; }
        if (st[q] === GAS && type[q] === FIRE) { m = FIRE; T = 1100; break; }
      }
    }
    if (!m) return;
    for (let h = 0; h < n; h++) { dmat[group[h]] = m; dtemp[group[h]] = T; }
  }
  const mat = MATS[m], rate = dset[group[0]] / 100;
  for (let h = 0; h < n; h++) {
    const c = group[h];
    if (st[c] !== NONE || Math.random() >= rate) continue;
    if (mat.special === 'neutron') { emitOne(c % W, (c / W) | 0, true); continue; }
    const s = stateAt(mat, T);
    type[c] = m; st[c] = s; temp[c] = T; life[c] = 0; aux[c] = 0; lat[c] = 0; sx[c] = 0; taken[c] = 0;
    if (m === FIRE) life[c] = 15 + (Math.random() * 20 | 0);
    if (s === STATIC) { P[c] = P0; G.groundDirty = true; }
  }
}

function runDrain(n) {
  const mode = dset[group[0]];
  for (let h = 0; h < n; h++) {
    const c = group[h], s = st[c];
    if (s === NONE || s === STATIC) continue;
    if (s === PART) {
      if (mode === DRAIN_ALL && bodies.has(bid[c])) { dcount[c]++; removeBody(bid[c]); }
      continue;
    }
    if (mode === DRAIN_GAS && s !== GAS) continue;
    if (mode === DRAIN_LIQUID && s !== LIQUID) continue;
    if (mode === DRAIN_POWDER && s !== POWDER) continue;
    dcount[c]++;
    clearCell(c);
    if (s === GAS) { P[c] = P0; Pref[c] = P0; }
  }
}
