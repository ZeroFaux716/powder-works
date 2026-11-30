// Free neutrons, fission and radioactive decay.
import { GAS, H, NONE, PART, SOL, STATIC, W } from './constants.js';
import { MATS } from './materials.js';
import { ABSF, ABST, BREED, CAPS, FISF, FIST, GASP, LV, HE, MODV, NUV, SCAT, SFV, WASTE, stateAt } from './tables.js';
import { G, Pref, aux, lat, life, ox, st, stamp, type } from './grid.js';
import { P, temp } from './flow.js';
import { cur } from './world.js';

// ---------- neutrons ----------
// Neutrons are not cells: they fly straight through the grid and only sometimes hit what they cross.
//
// A runaway chain reaction multiplies its neutrons far past what can be followed one by one, so each neutron
// followed stands for G.nW real ones. When there get to be too many, every other one is dropped (at random)
// and the rest count double; when there get to be too few, each is split in two and counts half. The real
// number, nCount x nW, can then grow without limit and so can the heat it makes, as in a real excursion.
export const MAXN = 6000, FIS_HEAT = 80;
const CROWDED = MAXN / 2, SPARSE = MAXN / 8;
export const nX = new Float32Array(MAXN), nY = new Float32Array(MAXN), nDX = new Float32Array(MAXN), nDY = new Float32Array(MAXN);
export const nFast = new Uint8Array(MAXN), nLife = new Uint16Array(MAXN);
// fuel that boils with heat to spare flashes to vapour at once and pushes out: this many atm per 1000 °C
// of heat beyond its boiling point
const FLASH_P = 0.6, DOPPLER = 4000;
// Heat that arrives faster than a cell can take it (more than BLAST_T in one go, which only a runaway
// manages) comes out as a pressure wave: BLAST_P atm per 1000 °C beyond that, into the cell if it is open
// (molten or boiled) or else into the open cells beside it
const BLAST_T = 1500, BLAST_P = 30;
function blast(i, x, y, p) {
  if (!SOL[st[i]]) { P[i] += p; return; }
  const near = [];
  if (x > 0 && !SOL[st[i - 1]]) near.push(i - 1);
  if (x < W - 1 && !SOL[st[i + 1]]) near.push(i + 1);
  if (y > 0 && !SOL[st[i - W]]) near.push(i - W);
  if (y < H - 1 && !SOL[st[i + W]]) near.push(i + W);
  for (const j of near) P[j] += p / near.length;
}

// The neutrons' bookkeeping for the reactor reading, in real neutrons per frame (smoothed): born from
// fission, and lost (absorbed, used up in fission, or escaped)
export const flux = { born: 0, lost: 0, rate: 0, last: 0 };

// a neutron of the same weight as the rest (one born from fission)
export function emit(x, y, fast) {
  if (G.nCount >= MAXN) return;
  const a = Math.random() * 6.2832, n = G.nCount++;
  nX[n] = x + 0.5; nY[n] = y + 0.5; nDX[n] = Math.cos(a); nDY[n] = Math.sin(a);
  nFast[n] = fast ? 1 : 0; nLife[n] = 900;
}

// one real neutron (from spontaneous fission or a source): it joins only as often as one in nW, so the
// real number stays right
export function emitOne(x, y, fast) { if (G.nW <= 1 || Math.random() * G.nW < 1) emit(x, y, fast); }

export function fission(i, x, y, t, s) {
  const w = G.nW, dT = FIS_HEAT * w;
  const T0 = temp[i];
  temp[i] = Math.min(T0 + dT, 1e6);
  let k = NUV[t] | 0;
  if (Math.random() < NUV[t] - k) k++;
  flux.born += k * w;
  for (; k > 0; k--) emit(x, y, true);
  if (dT > BLAST_T && s !== GAS && s !== PART) {
    // a runaway's worth of heat at once: the fuel here flashes straight to vapour, very hot and squeezed
    // into the space the metal took, and pushes out
    lat[i] = 0;
    if (s === STATIC) G.groundDirty = true;
    st[i] = GAS; stamp[i] = cur;
    P[i] += GASP[t] + BLAST_P * (dT - BLAST_T) / 1000; Pref[i] = P[i];
    return;
  }
  if (s === GAS) {
    // gas heated in place: its pressure rises with it
    const f = (temp[i] + 273.15) / (T0 + 273.15); P[i] *= f; Pref[i] *= f;
  } else if (s !== PART) {
    // heated past boiling by more than it takes to boil it all: it flashes to vapour at once and keeps the
    // heat to spare, so the vapour is very hot and at very high pressure. That is the blast that blows a
    // runaway core apart.
    const b = MATS[t].boil, c = CAPS[t];
    const spare = (temp[i] - b) * c + Math.max(0, lat[i]) - LV[t];
    if (temp[i] > b && spare > 0) {
      const Tg = b + spare / c;
      temp[i] = Math.min(Tg, 1e6);
      P[i] += GASP[t] * (temp[i] + 273.15) / (b + 273.15) + FLASH_P * (temp[i] - b) / 1000; Pref[i] = P[i];
      lat[i] = 0;
      if (s === STATIC) G.groundDirty = true;
      st[i] = GAS; stamp[i] = cur;
      return;
    }
  }
  if (s !== PART && Math.random() < Math.min(0.02, 0.003 * w)) {
    // the split atom is now fission waste
    type[i] = WASTE; life[i] = 0;
    const ns = s === GAS ? GAS : stateAt(MATS[WASTE], temp[i]);
    if (ns !== s && (ns === STATIC || s === STATIC)) G.groundDirty = true;
    st[i] = ns;
  }
}

// Keep the number followed between SPARSE and CROWDED, changing what each one stands for
function balance() {
  if (G.nCount > CROWDED) {
    let k = 0;
    for (let n = 0; n < G.nCount; n++) if (Math.random() < 0.5) {
      nX[k] = nX[n]; nY[k] = nY[n]; nDX[k] = nDX[n]; nDY[k] = nDY[n]; nFast[k] = nFast[n]; nLife[k] = nLife[n]; k++;
    }
    G.nCount = k; G.nW *= 2;
  } else if (G.nW > 1 && G.nCount < SPARSE) {
    const n0 = G.nCount;
    for (let n = 0; n < n0; n++) {
      const k = G.nCount++, a = Math.random() * 6.2832;
      nX[k] = nX[n]; nY[k] = nY[n]; nDX[k] = Math.cos(a); nDY[k] = Math.sin(a); nFast[k] = nFast[n]; nLife[k] = nLife[n];
    }
    G.nW /= 2;
  }
  if (!G.nCount) G.nW = 1;
}

export function stepNeutrons() {
  const before = G.nCount * G.nW;
  balance();
  const w = G.nW;
  let lost = 0;
  for (let n = G.nCount - 1; n >= 0; n--) {
    let alive = --nLife[n] > 0;
    for (let q = nFast[n] ? 2 : 1; q > 0 && alive; q--) {
      const ox = nX[n] | 0, oy = nY[n] | 0;
      nX[n] += nDX[n]; nY[n] += nDY[n];
      const x = Math.floor(nX[n]), y = Math.floor(nY[n]);
      if (x < 0 || x >= W || y < 0 || y >= H) { alive = false; break; }
      if (x === ox && y === oy) continue;
      const i = y * W + x, s = st[i];
      if (s === NONE) continue;
      // a gas is thin at normal pressure, but squeezed hard (fuel just boiled off in a runaway) it is as dense as a liquid
      const t = type[i], thin = s === GAS ? Math.min(1, 0.02 * P[i]) : 1, fast = nFast[n];
      // hot fuel is a little less willing to fission (the Doppler effect)
      const pf = (fast ? FISF[t] : FIST[t]) * thin / (1 + temp[i] / DOPPLER);
      if (pf > 0 && Math.random() < pf) { fission(i, x, y, t, s); alive = false; break; }
      const pa = (fast ? ABSF[t] : ABST[t]) * thin;
      if (pa > 0 && Math.random() < pa) {
        if (BREED[t] && s !== PART) {
          type[i] = BREED[t];
          const ns = stateAt(MATS[BREED[t]], temp[i]);
          if (ns !== s && (ns === STATIC || s === STATIC)) G.groundDirty = true;
          st[i] = ns;
        }
        alive = false; break;
      }
      if (Math.random() < SCAT[t] * thin) {
        const a = Math.random() * 6.2832;
        nDX[n] = Math.cos(a); nDY[n] = Math.sin(a);
        if (fast && Math.random() < MODV[t]) nFast[n] = 0;
      }
    }
    if (!alive) {
      lost++;
      const l = --G.nCount;
      nX[n] = nX[l]; nY[n] = nY[l]; nDX[n] = nDX[l]; nDY[n] = nDY[l]; nFast[n] = nFast[l]; nLife[n] = nLife[l];
    }
  }
  // the reactor reading: neutrons born against neutrons lost, and how fast the real number is growing
  const after = G.nCount * G.nW;
  flux.born *= 0.95; flux.lost = flux.lost * 0.95 + lost * w;
  const r = before > 0 && after > 0 ? Math.log(after / before) : 0;
  flux.rate = flux.rate * 0.95 + r * 0.05;
  flux.last = after;
}
// born this frame goes into flux.born at fission time, already smoothed with the rest
export function resetFlux() { flux.born = 0; flux.lost = 0; flux.rate = 0; flux.last = 0; G.nW = 1; }

// Decay heat, spontaneous fission and decay into the next element down the chain.
// Returns true if the cell changed into something else.
export function radiate(i, x, y, t, s) {
  const m = MATS[t];
  if (m.warm) temp[i] += m.warm;
  if (SFV[t] && Math.random() < SFV[t]) { temp[i] += FIS_HEAT; emitOne(x, y, true); emitOne(x, y, true); }
  const d = m.decay;
  if (!d || s === PART || Math.random() > d.p) return false;
  const to = d.into[d.into.length === 1 ? 0 : (Math.random() * d.into.length) | 0];
  type[i] = to; life[i] = 0; aux[i] = 0;
  temp[i] += d.q;
  const ns = stateAt(MATS[to], temp[i]);
  if (ns === STATIC || s === STATIC) G.groundDirty = true;
  st[i] = ns; stamp[i] = cur;
  if (d.alpha && Math.random() < 0.25) {
    // the alpha particle it threw off is a helium nucleus
    const j = y > 0 && st[i - W] === NONE ? i - W : x > 0 && st[i - 1] === NONE ? i - 1 : x < W - 1 && st[i + 1] === NONE ? i + 1 : -1;
    if (j >= 0) { type[j] = HE; st[j] = GAS; temp[j] = temp[i]; life[j] = 0; aux[j] = 0; stamp[j] = cur; }
  }
  return true;
}
