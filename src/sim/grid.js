// The grid of cells, the physics world, and the shared state object G.
import * as planck from 'planck';
import { GRAVITY, H, LIQUID, N, NONE, P0, W } from './constants.js';
import { need } from './reactions.js';
import { P, temp } from './flow.js';
import { cur } from './world.js';

// Shared state that several modules change. (ES module bindings can only be changed by their own module,
// so these live on one object instead.)
export const G = {
  ground: null,   // the static body that holds the walls (made once the world exists)
  groundDirty: true,   // the static ground body needs rebuilding
  lpCells: [],   // liquid cells holding squeezed pressure this frame
  nextId: 1,   // next part id
  nCount: 0,   // neutrons in flight
  nW: 1,       // real neutrons each one followed stands for (see neutrons.js)
  nextJointId: 1,   // next joint id
  grabBase: null,   // body a dragged part is pulled towards
  madeNews: null,   // the latest newly made compound, for the status line
  openEdges: true,   // whether loose things leave at the edge of the bench
  paintDir: 1,   // the way new inverters and pumps face
};
// ---------- the grid ----------
export const type = new Uint16Array(N);     // material id
export const st = new Uint8Array(N);        // cell state
export const life = new Int16Array(N);
export const aux = new Uint16Array(N);      // for fire: what it leaves behind
export const lat = new Float32Array(N);    // latent heat banked towards the next change of state
export const ox = new Float32Array(N).fill(1);   // how much of the air in a cell is still fresh: 1 is clean air, 0 is all burnt gas
export const Pref = new Float32Array(N).fill(P0);   // pressure at the end of last frame, to see how much each cell was squeezed
export const cpc = new Float32Array(N);
export const pcap = new Float32Array(N);   // pressure capacity per cell: 1 for gas, tiny for liquid
export const smooth = new Uint8Array(N);
export const LP = new Float32Array(N);     // extra pressure in squeezed liquid, atm
export const stocked = [];                 // liquid cells holding squeezed-in liquid this frame
export const stamp = new Uint8Array(N);
export const bid = new Uint16Array(N);
export const open = new Uint8Array(N);
export const cnd = new Float32Array(N);
export const HDX = new Float32Array(N), HDY = new Float32Array(N);   // pressure a fan adds across each right / bottom face
export const headFaces = [];
export const fan = new Uint8Array(N);      // things laid over cells. Fans: 1 blows right, 2 left, 3 up, 4 down. Electrics: 5 contact, 6 wire, 7 spark plug, 8 injector, 9 valve, 10 switch, 11 heater,
// 12-14 sensors (temperature, pressure, touch), 15 inverter, 16 pump, 17 electrode, 18 source, 19 drain, 20 pickup, 21 field coil
export const CONTACT = 5, WIRE = 6, PLUG = 7, INJECTOR = 8, VALVE = 9, SWITCH = 10, HEATER = 11;
export const SENSE_T = 12, SENSE_P = 13, SENSE_C = 14, INVERTER = 15, PUMP = 16, ELECTRODE = 17, SOURCE = 18, DRAIN = 19, PICKUP = 20, COIL = 21;
// Power cables and two-terminal branches are isolated from logic wires.
export const CABLE = 22, BATTERY = 23, RESISTOR = 24, CAPACITOR = 25, INDUCTOR = 26,
  WINDING = 27, BREAKER = 28, AC = 29, POWER_PUMP = 30;
// A source's material (0: not learnt yet, it takes the first thing that touches it) and the temperature it
// makes it at; how much a drain has taken in
// Electrical temperature above ambient and remaining arc glow in frames.
export const excess = new Float32Array(N), arc = new Uint8Array(N);
export const dmat = new Uint16Array(N), dtemp = new Int16Array(N), dcount = new Float32Array(N);
// what a drain takes: 1 everything loose (powders, liquids, gases), 2 gases, 3 liquids, 4 powders, 5 parts as well
export const DRAIN_LOOSE = 1, DRAIN_GAS = 2, DRAIN_LIQUID = 3, DRAIN_POWDER = 4, DRAIN_ALL = 5;
export const ddir = new Uint8Array(N);   // which way an inverter or pump faces: 1 right, 2 left, 3 up, 4 down
export const DIR_STEP = [0, 1, -1, -W, W];
// Each device's setting: how far a valve opens (0-100 %), puffs an injector sprays per frame, a switch on (1) or off (0)
export const dset = new Uint8Array(N);
export const DEV_DEFAULT = { [VALVE]: 100, [INJECTOR]: 6, [SWITCH]: 1, [HEATER]: 40, [SENSE_T]: 10, [SENSE_P]: 15, [SENSE_C]: 1, [INVERTER]: 1, [PUMP]: 3, [ELECTRODE]: 1, [SOURCE]: 25, [DRAIN]: 1, [PICKUP]: 10, [COIL]: 10,
  [BATTERY]: 12, [RESISTOR]: 10, [CAPACITOR]: 50, [INDUCTOR]: 100, [WINDING]: 10,
  [BREAKER]: 1, [AC]: 12, [POWER_PUMP]: 8 };
// a heater's and a temperature sensor's setting is tens of °C, a pressure sensor's tenths of an atmosphere
export const gate = new Float32Array(N).fill(1);   // how freely gas passes a cell: 1 normally, less in a part-open valve
// a valve's opening sets how freely gas passes it, on a steep curve: half open passes about 1 % as easily
export function valveGate(pct) { return pct >= 100 ? 1 : Math.pow(10, -4 * (1 - pct / 100)); }
export const INJ_RATE = 6, INJ_UNITS = 4;   // puffs of vapour an injector sprays per frame while live, and the fuel in each
export const lit = new Uint8Array(N);      // frames a wire stays lit up after carrying a pulse
export const eq = new Int32Array(N), eseen = new Uint32Array(N);
export const cpBuf = new Float64Array(Math.max(W, H));
export const dpBuf = new Float64Array(Math.max(W, H));
export const kfBuf = new Float64Array(Math.max(W, H));

export const world = planck.World({ gravity: planck.Vec2(0, GRAVITY) });
G.ground = world.createBody();
export const bodies = new Map();

// Parts drawn over other parts pass through the parts they were drawn over, as if on another layer, so a
// connecting rod can cross a flywheel or lie over a piston. Each pair is one number, smaller part id first.
export const passPairs = new Set();
export const pairKey = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;
// Parts on collision layers they do not share (see setLayers in parts.js) pass through each other too.
world.on('pre-solve', contact => {
  const a = contact.getFixtureA().getBody().getUserData(), b = contact.getFixtureB().getBody().getUserData();
  if (!a || !b) return;
  if (passPairs.size && passPairs.has(pairKey(a, b))) { contact.setEnabled(false); return; }
  const A = bodies.get(a), B = bodies.get(b);
  if (A && B && !(A.layers & B.layers)) contact.setEnabled(false);
});

// What is dissolved in a cell (alloys): one material (sol), as a fraction of the cell's atoms (sx). It belongs
// to the cell's material as it was when it dissolved (sh): if the cell has since become something else, the
// composition no longer counts (see solute() in alloys.js), so nothing that changes a cell's material has to
// remember to clear it. taken: how much of a cell's own material has already dissolved into neighbours.
export const sol = new Uint16Array(N), sx = new Float32Array(N), sh = new Uint16Array(N), taken = new Float32Array(N);

export function swap(i, j) {
  const t = type[i]; type[i] = type[j]; type[j] = t;
  const s = st[i]; st[i] = st[j]; st[j] = s;
  const f = temp[i]; temp[i] = temp[j]; temp[j] = f;
  const l = life[i]; life[i] = life[j]; life[j] = l;
  const a = aux[i]; aux[i] = aux[j]; aux[j] = a;
  const q = lat[i]; lat[i] = lat[j]; lat[j] = q;
  const nd = need[i]; need[i] = need[j]; need[j] = nd;
  const so = sol[i]; sol[i] = sol[j]; sol[j] = so;
  const sf = sx[i]; sx[i] = sx[j]; sx[j] = sf;
  const hh = sh[i]; sh[i] = sh[j]; sh[j] = hh;
  const tk = taken[i]; taken[i] = taken[j]; taken[j] = tk;
  stamp[i] = cur; stamp[j] = cur;
  // Pressure belongs to the square, but the gas in a bubble rising through liquid (or the air a falling drop
  // displaces) must take its pressure with it: liquid holds a tiny fraction of what gas does, so pressure left
  // behind in a square that liquid moves into would vanish. Fresh air travels with the gas the same way.
  if ((st[i] === LIQUID) !== (st[j] === LIQUID)) {
    const p = P[i]; P[i] = P[j]; P[j] = p;
    const r = Pref[i]; Pref[i] = Pref[j]; Pref[j] = r;
    const o = ox[i]; ox[i] = ox[j]; ox[j] = o;
  }
}

export function clearCell(i) { type[i] = 0; st[i] = NONE; life[i] = 0; aux[i] = 0; lat[i] = 0; need[i] = 0; sx[i] = 0; taken[i] = 0; }

// Melting, freezing, boiling and condensing all take or give energy. A cell that reaches the threshold
// holds at that temperature and banks the extra heat; only when the bank is full does it change state.
// Returns the state the cell should now be in.
