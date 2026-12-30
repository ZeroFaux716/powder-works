// The page: drawing the bench, the toolbar and palette, mouse and keys, undo, save and open.
import * as planck from 'planck';
import { AMBIENT, DRAFT, GAS, H, LIQUID, N, NONE, NOTHING, P0, PART, POWDER, S, SOL, STATIC, W } from './sim/constants.js';
import { ID, MATS } from './sim/materials.js';
import { FIRE, SMOKE, stateAt } from './sim/tables.js';
import { emf, fieldAt, fieldSources, dipole } from './sim/magnetism.js';
import { volts, amps, charge, losses, mutualV, wireR } from './sim/power.js';
import { excess, arc, AC, BATTERY, BREAKER, CABLE, CAPACITOR, INDUCTOR, POWER_PUMP, RESISTOR, WINDING, COIL, PICKUP, DRAIN, SOURCE, dcount, dmat, dtemp, passPairs, sx, CONTACT, DEV_DEFAULT, ELECTRODE, G, HEATER, INJECTOR, INVERTER, LP, PLUG, PUMP, SENSE_C, SENSE_P, SENSE_T, SWITCH, VALVE, WIRE, bid, bodies, ddir, dset, fan, gate, life, lit, open, ox, st, type } from './sim/grid.js';
import { made } from './sim/reactions.js';
import { flux, nFast, nX, nY } from './sim/neutrons.js';

// The reactor reading: how many neutrons there really are, and whether the chain reaction is growing.
// k is neutrons born from fission for each one lost; a doubling or halving time is how fast the real number changes.
function reactorText() {
  const real = G.nCount * G.nW;
  if (!G.nCount) return '';
  const n = real >= 1e9 ? (real / 1e9).toFixed(1) + ' billion' : real >= 1e6 ? (real / 1e6).toFixed(1) + ' million' : real >= 1e4 ? Math.round(real / 1e3) + ' thousand' : Math.round(real) + '';
  const k = flux.lost > 0.5 ? flux.born / flux.lost : 0, r = flux.rate * 60;
  const secs = v => { const t = Math.LN2 / Math.abs(v); return t < 1 ? t.toFixed(2) + ' s' : t < 10 ? t.toFixed(1) + ' s' : Math.round(t) + ' s'; };
  let state;
  if (!flux.born) state = 'no chain reaction';
  else if (k > 1.03 && r > 0.1) state = 'supercritical (k ' + k.toFixed(2) + '), doubling every ' + secs(r);
  else if (k < 0.97) state = 'subcritical (k ' + k.toFixed(2) + ')' + (r < -0.1 ? ', halving every ' + secs(r) : ', kept going by a source');
  else state = 'critical (k ' + k.toFixed(2) + '), steady';
  return n + ' neutrons · ' + state + ' · ';
}
import { FX, FY, P, temp } from './sim/flow.js';
import { bodiesAt, removeBody } from './sim/parts.js';
import { grab, jointNear, jointPoint, jrecs, linkable, links, wheelR, longAxis, makeJoint, makeLink, movePart, removeJoint, removeLink, setJointKind, setLinkRatio, setMotor, setSpring, snapPoint, springEnds, ungrab } from './sim/joints.js';
import { restore, snapshot, step } from './sim/world.js';
import { alloyName, massOf, massShare, meltWith, pct, solute } from './sim/alloys.js';
import { isBrittle, partStrength } from './sim/strength.js';
import { MASS_SCALE, fmt, jointInfo, linkInfo, partInfo } from './sim/info.js';
import { DEV_TOOLS, addBody, cellsRect, draft, finishPart, floodRegion, lineCells, makePart, paint, passedLast } from './sim/editing.js';
import { loadPreset } from './sim/scenes.js';
import { setSource } from './sim/sources.js';
import { LAYERS, setLayers } from './sim/parts.js';
import { clipJoints, clipPicture, cloneClip, copyRegion, cutRegion, mirrorClip, mirrorClipV, pasteClip, turnClip } from './sim/clip.js';

// ---------- rendering and input ----------
const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const over = document.getElementById('overlay');
const octx = over.getContext('2d');
const OS = over.width / W;
const img = ctx.createImageData(W, H);
const px = img.data;
const shade = new Int8Array(N);
for (let i = 0; i < N; i++) shade[i] = (Math.random() * 16 | 0) - 8;
const BG = MATS[0].color;
const JCOL = { hinge: '#f5d76e', motor: '#6ee0f5', slider: '#f29bd0', spring: '#9be37a', weld: '#f08a5d', gear: '#d9a441', belt: '#8fb4d9' };
const SEL = '#f2a33a';
const HINTS = {
  components: 'Press Play. A pump fills the high tank until the water touches a sensor; electrodes split water (switch on); a heat sensor keeps a pot at 90 °C; a spring relief valve vents a heated chamber (switch on).',
  refinery: 'Press Play and wait. The crude boils off fraction by fraction: gasoline, kerosene and diesel collect in the three jars, fuel gas in the holder on top, tar stays in the pot. Click a heater with Move to change it.',
  chem: 'Press Play. Sodium meets chlorine (top left); zinc dissolves in acid (bottom left); heat one end of the iron and sulfur mix; switch on the crucible heaters to smelt iron from rust and charcoal; the plant on the right: both feeds, then the spark.',
  transformer: 'Press Play. Click W to change turns or the green breaker to disconnect the load.',
  overload: 'Press Play. The thin link on the left melts. Open the right breaker to stop the arc.',
  alternator: 'Play, then click the green breaker to cut the load. Click R to change resistance.',
  station: 'Press Play. Fuel drives the flywheel. The flywheel induces voltage in the winding. Open the breaker to cut pump power.',
  engine: 'Press Play. To throttle, pick Move and click the green valve under the air duct (or the injector line) and turn it down. The flywheel lobe times the spark, fuel and exhaust.',
  crank: 'Building. Press Play, then touch the gasoline in the cylinder with Fire.',
  cylinder: 'Building. Press Play, then touch the gasoline inside the cylinder with Fire.',
  steam: 'Building. Press Play, then hold Fire under the copper boiler plate until the water boils.',
  forge: 'Building. Press Play, then touch the coal with Fire and watch which metal bars survive.',
  thermite: 'Building. Press Play, then touch the top of the magnesium fuse with Fire.',
  diesel: 'Press Play. The falling ram squeezes the air until it is hot enough to light the fuel.',
  hydraulic: 'Press Play. The light ram sinks and lifts the heavier load through the water.',
  wind: 'Press Play. The fan blows down the duct and turns the paddle wheel. Flow view shows the stream.',
  reactor: 'Press Play, then drag the control rods up with Move. Let go and they drop back in.',
  blank: 'Pick a material, draw with Brush or build parts with Part and Block, then press Play.'
};
const TOOL_HINTS = {
  contact: 'Paint contacts where a part will pass over them. While a part covers a contact, everything wired to it is live.',
  wire: 'Paint wire from a contact to plugs, injectors and valves. Wires join where they touch, even diagonally. Brush size 1 draws thin wire.',
  plug: 'Paint a spark plug into open space. It sparks every frame its circuit is live and lights fuel vapor next to it.',
  injector: 'Paint an injector line from inside a tank to where it should spray. While live, its open end sprays whatever liquid or gas the line touches in the tank. Click it with Move to set how much.',
  valve: 'Paint a valve over a gap or a wall. It is solid wall while unpowered and opens while its circuit is live. Click it with Move to set how far it opens.',
  heater: 'Paint a heater onto a wall, a pipe or a pot and wire it up. While live it holds that spot at its set temperature (400 °C to start). Click it with Move to change it.',
  switch: 'Paint a switch and wire it up. While it is on, everything wired to it is live. Click it with Move to turn it on or off.',
  fan: 'Paint a patch of fan in open space. Arrow buttons or arrow keys set which way it blows.',
  heat: 'Hold on anything to heat it. Metals melt at their real melting points.',
  cool: 'Hold on anything to chill it. Water freezes, and gases turn liquid if you go cold enough.',
  source: 'Paint a source. It keeps making the first thing that touches it, or pick its material in its panel (Move tool, click it).',
  drain: 'Paint a drain. It takes away everything loose that reaches it; choose what it takes in its panel (Move tool, click it).',
  select: 'Drag a box around what to copy. Then Ctrl+C copies, Ctrl+X cuts, Delete clears it, and Stamps keeps it. Parts partly inside come whole.',
  move: 'Drag a part to move it. Q and E or the mouse wheel turn it. Click a joint to edit it.',
  hinge: 'Click where two parts meet to pin them, or on one part to pin it to the background. Snaps to centres and joints.',
  motor: 'Click a part to drive it around that point. Click an existing joint to edit it.',
  gear: 'Click a hinge, motor or slider, then another: they move in step, the second turning the other way. A slider and a wheel make a rack and pinion.',
  belt: 'Click a hinge or motor, then another: they turn in step, the same way round.',
  weld: 'Click where two parts meet to fix them together, or on one part to fix it to the background. They stay at the angle they are now.',
  slider: 'Press on a part and drag along the direction it should travel. A short click uses its long side.',
  spring: 'Press on a part and drag to where the other end goes: another part, or empty background. Click its middle with Move to set stiffness and length.',
  sensor: 'Paint a sensor and wire it up. It powers its circuit while it is past its setting: heat (150 °C to start), pressure or touch. Click it with Move to change it.',
  inverter: 'Paint an inverter between two wires. It powers the wire in front whenever the wire behind is not powered. The arrows by Fan set which way it faces.',
  magnet: 'Click a rigid part to magnetize it. Click again to reverse its poles, then again to remove the magnet.',
  thin: 'Paint over a cable to make a thin link. It heats faster and melts at 1085 °C.',
  core: 'Draw a continuous iron path behind two windings to link their magnetic flux.',
  cable: 'Draw a closed cable loop. Drop components onto straight sections. Cables connect along edges. Use Shift to draw a line.',
  battery: 'Click a straight cable to insert a DC supply. The arrow points toward positive. Use arrow keys to orient it.',
  ac: 'Click a cable to insert a 0.5 Hz sine supply. Use Move to change peak voltage.',
  breaker: 'Click a cable to insert a breaker. Click it with Move to open or close the loop.',
  resistor: 'Click a cable to insert resistance. Use Move to set ohms and see instantaneous power.',
  capacitor: 'Click a cable to insert a capacitor. Use Move to set millifarads and see stored energy.',
  inductor: 'Click a cable to insert an inductor. Use Move to set millihenries and see stored energy.',
  winding: 'Insert into a closed cable loop near a magnet. Arrow keys set the axis. Current applies torque and motion induces voltage.',
  powerpump: 'Insert into a cable loop beside a logic wire or pump. The drive converts absorbed power to control pulses.',
  coil: 'Logic device. For power circuits use Winding. Wire a field coil to a switch to push or turn magnets. Use Move to adjust strength and direction.',
  pickup: 'Logic sensor. For variable loads use Winding. Paint near a moving magnet and wire to a device. Use Move to set winding direction and turns. Each loop rectifies both polarities.',
  pump: 'Paint a pump into a pipe and wire it up. While live it pushes liquid the way it faces, up hill too; nothing flows back through it. The arrows by Fan set the way.',
  electrode: 'Paint electrodes into a liquid compound and wire them up. While live they split it: water into hydrogen and oxygen, molten salt into sodium and chlorine.'
};

let tool = 'fire', view = 0, playing = false, brush = 3, preset = 'transformer', curMat = ID.sand;
// an alloy picked from Made so far: { h: metal id, s: dissolved id, x: atom fraction, name, wt: share by mass }
let curAlloy = null;
let down = false, lastX = -1, lastY = -1, hoverX = -1, hoverY = -1, hoverFX = -1, hoverFY = -1, dragX = 0, dragY = 0;
// Powder Toy's drawing keys: Shift-drag a line, Ctrl-drag (Cmd on a Mac) a filled rectangle, with Alt held
// the line snaps to 45° steps and the rectangle to a square; Ctrl+Shift-click fills an area.
let shape = null, altHeld = false, altUsed = false;

// ---------- grid ----------
// Grid lines run through cell centres every gridN cells. With Snap on, line and box ends, Block corners,
// joints and moved parts lock to it. Kept by the browser between visits, not in saved benches.
let gridOn = false, gridN = 10, snapOn = false;
try { const g = JSON.parse(localStorage.getItem('powder-works-grid') || 'null'); if (g) { gridOn = !!g.on; gridN = +g.n || 10; snapOn = !!g.snap; } } catch (e) {}
const keepGrid = () => { try { localStorage.setItem('powder-works-grid', JSON.stringify({ on: gridOn, n: gridN, snap: snapOn })); } catch (e) {} };
const snapCell = v => snapOn ? Math.round(v / gridN) * gridN : v;
// joints: an existing joint or a part's centre still wins when the pointer is right on it
function snapAt(fx, fy) {
  const s = snapPoint(fx, fy);
  if (!snapOn || s.joint || s.center) return s;
  return { x: snapCell(Math.floor(fx)) + 0.5, y: snapCell(Math.floor(fy)) + 0.5 };
}
let drag = null, sel = null, snap = null, fanDir = 1;

function label(t, s) {
  const m = MATS[t];
  if (s === NONE) return 'Air';
  if (m.special || m.fixed) return m.name;
  const low = m.name.toLowerCase();
  if (s === GAS) return m.names ? m.names[2] : m.boil > AMBIENT ? m.name + ' vapor' : m.name;
  if (s === LIQUID) return m.names ? m.names[1] : m.melt > AMBIENT ? 'Molten ' + low : m.boil > AMBIENT ? m.name : 'Liquid ' + low;
  if (s === POWDER) return m.name;
  if (s === PART || s === DRAFT) return m.name + ' part';
  return m.names ? m.names[0] : m.melt > AMBIENT ? m.name : 'Frozen ' + low;
}

function render() {
  const selId = sel && sel.rb ? sel.rb.id : -1;
  for (let i = 0, o = 0; i < N; i++, o += 4) {
    const t = type[i], s = st[i], T = view===2 && fan[i]>=CABLE ? AMBIENT+excess[i] : temp[i];
    let r, g, b;
    if (view === 2) {
      if (T < AMBIENT) {
        const k = Math.min(1, (AMBIENT - T) / 220);
        r = 20 - 10 * k; g = 110 * k; b = 40 + 215 * k;
      } else {
        const k = Math.min(1, (T - AMBIENT) / 1500);
        r = Math.min(255, 20 + k * 3 * 235);
        g = Math.min(255, Math.max(0, (k - 0.33) * 3 * 255));
        b = k < 0.66 ? 40 * (1 - k) : (k - 0.66) * 3 * 255;
      }
      if (SOL[s]) { r = r * 0.8 + 30; g = g * 0.8 + 30; b = b * 0.8 + 34; }
    } else {
      if (s === NONE) {
        r = BG[0]; g = BG[1]; b = BG[2];
        if (T > 120) { const k = Math.min(1, (T - 120) / 1400); r += 70 * k; g += 18 * k; }
      } else {
        const m = MATS[t];
        if (t === FIRE) {
          const f = Math.min(1, life[i] / 30);
          r = 255; g = 80 + 160 * f; b = 20 + 110 * f * f;
          if (T > 2000) { g = 236; b = 222; }
        } else if (t === SMOKE) {
          const f = Math.min(1, life[i] / 90), c = m.color;
          r = BG[0] + (c[0] - BG[0]) * f; g = BG[1] + (c[1] - BG[1]) * f; b = BG[2] + (c[2] - BG[2]) * f;
        } else if (s === GAS) {
          const c = m.gasColor || m.color;
          r = c[0] * 0.5 + BG[0] * 0.5; g = c[1] * 0.5 + BG[1] * 0.5; b = c[2] * 0.5 + BG[2] * 0.5;
          if (T > 600) { const k = Math.min(1, (T - 600) / 1500); r += (255 - r) * k * 0.6; g += (140 - g) * k * 0.4; }
        } else {
          const c = (s === STATIC && m.solidColor) || m.color;
          r = c[0]; g = c[1]; b = c[2];
          if (sx[i] > 0) {
            // an alloy takes on some of the colour of what is dissolved in it (carbon darkens iron, zinc yellows copper)
            const so = solute(i);
            if (so) { const cs = MATS[so].color, k = Math.min(0.6, sx[i] * 2.5); r += (cs[0] - r) * k; g += (cs[1] - g) * k; b += (cs[2] - b) * k; }
          }
          if (s === LIQUID) { r += 10; g += 10; b += 10; }
          else { const n = shade[i]; r += n; g += n; b += n; }
          if (s === PART) {
            // darken the outline so separate parts read as separate; the selected part gets an orange one
            const id = bid[i], x = i % W, y = (i / W) | 0;
            const edge = (x > 0 && bid[i - 1] !== id) || (x < W - 1 && bid[i + 1] !== id) ||
                         (y > 0 && bid[i - W] !== id) || (y < H - 1 && bid[i + W] !== id);
            if (id === selId) {
              if (edge) { r = 242; g = 163; b = 58; } else { r += 18; g += 14; b += 6; }
            } else if (edge) { r *= 0.78; g *= 0.78; b *= 0.78; }
          }
          // hot things glow: red, then orange, then towards white
          if (T > 350) {
            const k = Math.min(1, (T - 350) / 900);
            r += (255 - r) * k; g += (120 - g) * k * 0.7; b *= 1 - k * 0.75;
            if (T > 1250) { const k2 = Math.min(1, (T - 1250) / 1600); g += (245 - g) * k2; b += (215 - b) * k2 * 0.8; }
          }
        }
      }
      const dm = draft[i];
      if (dm) {
        // a part being drawn shows on top of whatever is there, lightened
        const c = MATS[dm].color;
        r = c[0] + (255 - c[0]) * 0.3; g = c[1] + (255 - c[1]) * 0.3; b = c[2] + (255 - c[2]) * 0.3;
      }
      const fd = fan[i];
      if (fd >= CONTACT) {
        // electrics: dull when idle, bright while their circuit is live
        const hot = lit[i] >= 4;
        let er, eg, eb, k = 0.6;
        if (fd >= CABLE) {
          const hotWire = Math.min(1,Math.max(0,excess[i]/760));
          const thin = fd===CABLE && dset[i]===1;
          er = thin ? 255 : 60+195*hotWire; eg = (thin ? 174 : 186)-112*hotWire;
          eb = (thin ? 65 : 184)*(1-hotWire); k = 0.9;
        }
        else if (fd === CONTACT) { er = 214; eg = 176; eb = 64; if (s === PART) k = 0.35; }
        else if (fd === WIRE) { er = 176; eg = 102; eb = 58; k = 0.55; }
        else if (fd === PLUG) { er = 225; eg = 232; eb = 240; }
        else if (fd === INJECTOR) { er = 168; eg = 116; eb = 222; k = s === LIQUID ? 0.3 : 0.55; }
        else if (fd === HEATER) { er = 214; eg = 92; eb = 56; k = 0.2; }
        else if (fd >= SENSE_T && fd <= SENSE_C) { er = 79; eg = 209; eb = 197; k = 0.6; }
        else if (fd === INVERTER) { er = 199; eg = 125; eb = 255; k = 0.7; }
        else if (fd === COIL) { er = 80; eg = 219; eb = 221; k = 0.9; }
        else if (fd === PICKUP) { er = 255; eg = 145; eb = 77; k = 0.9; }
        else if (fd === PUMP) { er = 58; eg = 123; eb = 213; k = s === LIQUID ? 0.35 : 0.6; }
        else if (fd === ELECTRODE) { er = 201; eg = 209; eb = 217; k = 0.6; }
        else if (fd === SOURCE) { er = 79; eg = 208; eb = 138; k = s === NONE ? 0.55 : 0.3; }
        else if (fd === DRAIN) { er = 107; eg = 79; eb = 196; k = s === NONE ? 0.7 : 0.4; }
        else if (fd === SWITCH) { if (dset[i]) { er = 120; eg = 230; eb = 90; k = 0.85; } else { er = 150; eg = 60; eb = 52; k = 0.85; } }
        else { er = 92; eg = 200; eb = 120; k = s === STATIC ? 0.5 : 0.25; }
        if (devMask[i]) { er = 242; eg = 163; eb = 58; k = 0.85; }
        else if (hot) { er += (255 - er) * 0.6; eg += (240 - eg) * 0.6; eb += (150 - eb) * 0.4; k = Math.min(0.9, k + 0.3); }
        r += (er - r) * k; g += (eg - g) * k; b += (eb - b) * k;
      } else if (fd && !SOL[s]) {
        // fan cells: teal, with bands that march the way it blows
        const x = i % W, y = (i / W) | 0, tt = frameNo >> 2;
        const ph = fd === 1 ? x - tt : fd === 2 ? x + tt : fd === 3 ? y + tt : y - tt;
        const on = (ph & 3) === 0;
        r += on ? 40 : 12; g += on ? 100 : 44; b += on ? 104 : 46;
      }
      if (view === 3) {
        // how far gas travelled through this cell last frame
        if (SOL[s]) { r = 58; g = 64; b = 72; }
        else {
          const x = i % W;
          const q = (Math.abs(FX[i]) + Math.abs(FY[i]) + (x > 0 ? Math.abs(FX[i - 1]) : 0) + (i >= W ? Math.abs(FY[i - W]) : 0)) * 0.5 / Math.max(0.3, P[i]);
          const k = Math.min(1, q * 0.8), mix = s === NONE ? 0 : 0.35;
          r = r * mix + (BG[0] + (90 - BG[0]) * k) * (1 - mix);
          g = g * mix + (BG[1] + (235 - BG[1]) * k) * (1 - mix);
          b = b * mix + (BG[2] + (210 - BG[2]) * k) * (1 - mix);
        }
      } else if (view === 4) {
        // fresh air blue, burnt gas (air with no oxygen left) amber, fuel that has not burned yet green
        if (SOL[s]) { r = 58; g = 64; b = 72; }
        else if (s === NONE) {
          const k = 1 - ox[i];
          r = 34 + (206 - 34) * k; g = 70 + (118 - 70) * k; b = 118 + (40 - 118) * k;
        } else if (t === FIRE) { /* flames keep their colour */ }
        else if (MATS[t].burn && s !== POWDER) { r = 118; g = 236; b = 92; }
        else { r = r * 0.45 + 20; g = g * 0.45 + 20; b = b * 0.45 + 24; }
      } else if (view === 1) {
        if (SOL[s]) { r = 58; g = 64; b = 72; }
        else {
          const d = P[i] - P0;
          let pr, pg, pb, k;
          if (d >= 0) { k = Math.min(1, d / 3); pr = 255; pg = 96; pb = 56; }
          else { k = Math.min(1, -d); pr = 64; pg = 128; pb = 255; }
          const mix = s === NONE ? 0 : 0.35;
          r = r * mix + (BG[0] + (pr - BG[0]) * k) * (1 - mix);
          g = g * mix + (BG[1] + (pg - BG[1]) * k) * (1 - mix);
          b = b * mix + (BG[2] + (pb - BG[2]) * k) * (1 - mix);
        }
      }
    }
    px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
  }
  if (view === 0 && passPairs.size) showHiddenParts(selId);
  // neutrons in flight: fast ones white, slowed ones green
  for (let n = 0; n < G.nCount; n++) {
    const o = ((nY[n] | 0) * W + (nX[n] | 0)) * 4;
    if (nFast[n]) { px[o] = 235; px[o + 1] = 255; px[o + 2] = 250; }
    else { px[o] = 90; px[o + 1] = 240; px[o + 2] = 150; }
  }
  ctx.putImageData(img, 0, 0);
  drawOverlay();
}

// Where parts that pass through each other overlap, only one owns each grid square. Show the other one
// through it, faintly, so a rod crossing a flywheel stays visible all the way along.
function showHiddenParts(selId) {
  const ids = new Set();
  for (const k of passPairs) { ids.add(Math.floor(k / 65536)); ids.add(k % 65536); }
  for (const id of ids) {
    const rb = bodies.get(id);
    if (!rb) continue;
    const pos = rb.b.getPosition(), a = rb.b.getAngle(), c = Math.cos(a), s = Math.sin(a);
    const px0 = pos.x / S, py0 = pos.y / S, col = MATS[rb.mat].color;
    // lightened, so a part over another of the same material still shows
    const [cr, cg, cb] = id === selId ? [242, 163, 58] : col.map(v => v + (255 - v) * 0.45), k = id === selId ? 0.6 : 0.5;
    for (let iy = 0; iy < rb.h; iy++) for (let ix = 0; ix < rb.w; ix++) {
      if (!rb.occ[iy * rb.w + ix]) continue;
      const lx = ix + rb.ox + 0.5, ly = iy + rb.oy + 0.5;
      const X = Math.floor(px0 + c * lx - s * ly), Y = Math.floor(py0 + s * lx + c * ly);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = Y * W + X;
      if (st[i] !== PART || bid[i] === id) continue;
      const o = i * 4;
      px[o] += (cr - px[o]) * k; px[o + 1] += (cg - px[o + 1]) * k; px[o + 2] += (cb - px[o + 2]) * k;
    }
  }
}

function drawGrid() {
  // faint lines through cell centres; every 5th a little stronger, for counting
  for (const strong of [false, true]) {
    octx.beginPath();
    for (let k = 0, x = 0; x < W; k++, x += gridN) if ((k % 5 === 0) === strong) { octx.moveTo((x + 0.5) * OS, 0); octx.lineTo((x + 0.5) * OS, H * OS); }
    for (let k = 0, y = 0; y < H; k++, y += gridN) if ((k % 5 === 0) === strong) { octx.moveTo(0, (y + 0.5) * OS); octx.lineTo(W * OS, (y + 0.5) * OS); }
    octx.lineWidth = 1;
    octx.strokeStyle = strong ? 'rgba(183,198,214,0.28)' : 'rgba(183,198,214,0.12)';
    octx.stroke();
  }
}

function ring(x, y, rad, color, width, dash) {
  octx.beginPath();
  octx.arc(x * OS, y * OS, rad, 0, Math.PI * 2);
  if (dash) octx.setLineDash([3, 3]);
  octx.lineWidth = width;
  octx.strokeStyle = color;
  octx.stroke();
  octx.setLineDash([]);
}

function zigzag(ax, ay, bx, by, color, width) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const turns = Math.max(4, Math.min(16, Math.round(L / 2.5)));
  octx.beginPath();
  octx.moveTo(ax * OS, ay * OS);
  for (let k = 1; k < turns * 2; k++) {
    const f = k / (turns * 2), side = k % 2 ? 1 : -1;
    octx.lineTo((ax + dx * f + nx * side * 1.2) * OS, (ay + dy * f + ny * side * 1.2) * OS);
  }
  octx.lineTo(bx * OS, by * OS);
  octx.lineWidth = width; octx.strokeStyle = color; octx.stroke();
}
// ---------- live information ----------
// What the inspector lists for the selection (info.js works the numbers out), refreshed ten times a second.
// Click a row to graph it over the last 10 seconds of play.
const insInfo = document.getElementById('insInfo'), insPlot = document.getElementById('insPlot');
const insGraph = document.getElementById('insGraph'), insGraphCap = document.getElementById('insGraphCap');
const gctx = insGraph.getContext('2d');
const HISTORY = 600;                       // 10 s of frames
let graphKey = null, history = [], infoFor = null;
function readings() {
  if (!sel) return null;
  if (sel.dev === CABLE) {
    const i=sel.cells[0];
    return [
      {key:'thermal',label:'Temperature',value:AMBIENT+excess[i],unit:'°C',dp:1},
      {key:'amps',label:'Current',value:amps[i],unit:'A',dp:3},
      {key:'heat',label:'Heating',value:losses[i],unit:'W',dp:4},
      {key:'ohms',label:'Resistance',value:1000*wireR(i),unit:'mΩ',dp:1}
    ];
  }
  if (sel.dev > CABLE) {
    const i = sel.cells[0], d = fan[i];
    const list = [
      { key:'volts', label:'Voltage', value:volts[i], unit:'V', dp:2 },
      { key:'amps', label:'Current', value:amps[i], unit:'A', dp:3 },
      { key:'watts', label:'Power', value:volts[i]*amps[i], unit:'W', dp:3, note:'Positive absorbs power, negative delivers it.' }
    ];
    if (d===BATTERY) list.push({key:'charge',label:'Remaining',value:charge(i)*100,unit:'%',dp:1});
    list.push({key:'heat',label:'Heating',value:losses[i],unit:'W',dp:3});
    list.push({key:'thermal',label:'Temperature',value:AMBIENT+excess[i],unit:'°C',dp:1});
    if (d===INDUCTOR || d===WINDING) list.push({key:'mutual',label:'Mutual EMF',value:mutualV[i],unit:'V',dp:3});
    if (d===CAPACITOR) list.push({key:'stored',label:'Stored',value:0.0005*dset[i]*dcount[i]**2,unit:'J',dp:4});
    if (d===INDUCTOR) list.push({key:'stored',label:'Self energy',value:0.0005*dset[i]*dcount[i]**2,unit:'J',dp:4,note:'Air self-inductance only. Shared flux is excluded.'});
    if (d===WINDING) {
      list.push({key:'emf',label:'Motion EMF',value:emf[i],unit:'V',dp:2});
      list.push({key:'converted',label:'To shaft',value:-amps[i]*emf[i],unit:'W',dp:3,note:'Negative means mechanical energy is being converted to electricity.'});
    }
    return list;
  }
  if (sel.rb) return partInfo(sel.rb, jrecs.filter(r => r.A === sel.rb || r.B === sel.rb), partName);
  if (sel.rec && sel.rec.j) return jointInfo(sel.rec);
  if (sel.link) return linkInfo(sel.link);
  return null;
}
function defaultGraph() {
  if (sel.dev === CABLE) return 'thermal';
  if (sel.dev > CABLE) return sel.dev===RESISTOR ? 'watts' : 'amps';
  if (sel.link) return 's2';
  if (sel.rec) return sel.rec.kind === 'slider' ? 'vel' : sel.rec.kind === 'spring' ? 'force' : 'rpm';
  return jrecs.some(r => (r.A === sel.rb || r.B === sel.rb) && (r.kind === 'hinge' || r.kind === 'motor') && !r.B) ? 'spin' : 'speed';
}
// a new selection: build the rows
function startInfo() {
  const list = readings();
  insInfo.hidden = !list; insPlot.hidden = !list;
  infoFor = sel; history = [];
  if (!list) return;
  graphKey = defaultGraph();
  insInfo.textContent = '';
  for (const r of list) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = r.label; dt.dataset.key = dd.dataset.key = r.key;
    if (r.note) dt.title = dd.title = r.note;
    insInfo.append(dt, dd);
  }
  updateInfo(list);
}
function updateInfo(list) {
  list = list || readings();
  if (!list) return;
  const byKey = new Map(list.map(r => [r.key, r]));
  for (const el of insInfo.children) {
    const r = byKey.get(el.dataset.key);
    el.classList.toggle('on', el.dataset.key === graphKey);
    if (el.tagName === 'DD') el.textContent = r ? fmt(r.value, r.dp) + (r.unit ? ' ' + r.unit : '') : '–';
  }
}
insInfo.addEventListener('click', ev => {
  const key = ev.target.dataset && ev.target.dataset.key;
  if (!key) return;
  graphKey = key; history = [];
  updateInfo(); drawGraph();
});
function sampleGraph() {
  if (!graphKey || !sel || infoFor !== sel) return;
  const r = (readings() || []).find(x => x.key === graphKey);
  if (!r || !isFinite(r.value)) return;
  history.push(r.value);
  if (history.length > HISTORY) history.shift();
}
function drawGraph() {
  const w = insGraph.width = insGraph.clientWidth * devicePixelRatio || 260, h = insGraph.height = 72 * devicePixelRatio;
  gctx.clearRect(0, 0, w, h);
  const r = (readings() || []).find(x => x.key === graphKey);
  if (!r) { insGraphCap.textContent = ''; return; }
  if (history.length < 2) { insGraphCap.textContent = r.label + ': press Play to graph it'; return; }
  let lo = Math.min(...history), hi = Math.max(...history);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const X = k => (k + HISTORY - history.length) / (HISTORY - 1) * w, Y = v => h - (v - lo) / (hi - lo) * h;
  if (lo < 0 && hi > 0) { gctx.strokeStyle = 'rgba(183,198,214,0.25)'; gctx.lineWidth = 1; gctx.beginPath(); gctx.moveTo(0, Y(0)); gctx.lineTo(w, Y(0)); gctx.stroke(); }
  gctx.beginPath();
  history.forEach((v, k) => k ? gctx.lineTo(X(k), Y(v)) : gctx.moveTo(X(k), Y(v)));
  gctx.strokeStyle = '#f2a33a'; gctx.lineWidth = 1.5 * devicePixelRatio; gctx.stroke();
  const unit = r.unit ? ' ' + r.unit : '';
  insGraphCap.textContent = r.label + ' over the last ' + Math.round(history.length / 60) + ' s: ' + fmt(Math.min(...history), r.dp) + ' to ' + fmt(Math.max(...history), r.dp) + unit + ', now ' + fmt(history[history.length - 1], r.dp) + unit;
}
// Arrows on the bench for a selected part: its velocity from its centre, and the force on it at each joint.
function drawArrows() {
  if (!sel || !sel.rb || !bodies.has(sel.rb.id)) return;
  const b = sel.rb.b, c = b.getWorldCenter(), v = b.getLinearVelocity();
  const sp = Math.hypot(v.x, v.y);
  if (sp > 0.02) arrow(c.x / S, c.y / S, v.x / sp, v.y / sp, Math.min(40, 6 + sp * 8), '#6fc3ff');
  for (const rec of jrecs) {
    if (!rec.j || (rec.A !== sel.rb && rec.B !== sel.rb)) continue;
    const f = rec.j.getReactionForce(60), F = Math.hypot(f.x, f.y);
    if (F < 1e-6) continue;
    const sign = rec.B === sel.rb ? 1 : -1, [x, y] = jointPoint(rec);
    arrow(x, y, sign * f.x / F, sign * f.y / F, Math.min(40, 6 + 34 * (rec.cap ? rec.load / rec.cap : 0)), jointColor(rec, '#e8eef5'));
  }
}
function arrow(x, y, ux, uy, len, color) {
  const x2 = (x + ux * len) * OS, y2 = (y + uy * len) * OS;
  octx.beginPath(); octx.moveTo(x * OS, y * OS); octx.lineTo(x2, y2);
  octx.strokeStyle = color; octx.lineWidth = 2; octx.stroke();
  const a = Math.atan2(uy, ux), hs = 7;
  octx.beginPath(); octx.moveTo(x2, y2);
  octx.lineTo(x2 - hs * Math.cos(a - 0.45), y2 - hs * Math.sin(a - 0.45));
  octx.lineTo(x2 - hs * Math.cos(a + 0.45), y2 - hs * Math.sin(a + 0.45));
  octx.closePath(); octx.fillStyle = color; octx.fill();
}

// a joint's colour: its own, turning amber past half of what its pins can take and red near the limit
const LOAD_AMBER = '#e8b04a', LOAD_RED = '#ef5b4f';
function jointColor(rec, base) {
  const f = rec.cap ? rec.load / rec.cap : 0;
  return f > 0.85 ? LOAD_RED : f > 0.5 ? LOAD_AMBER : base;
}
function jointSub(rec) {
  const what = rec.kind === 'spring' ? (rec.B ? 'Joins two parts' : 'Hangs a part from the background')
    : rec.kind === 'slider' ? 'Part slides along a fixed track' : rec.kind === 'weld' ? (rec.B ? 'Fixes two parts together' : 'Fixes a part to the background')
    : rec.B ? 'Joins two parts' : 'Pins a part to the background';
  const l = loadText(rec);
  return l ? what + ' · ' + l : what;
}
const loadText = rec => rec.cap ? 'load ' + Math.round(100 * rec.load / rec.cap) + '% of what its pins can take' : '';
// ---------- gears and belts ----------
// A gear is drawn as a toothed line between its two pins, a belt as two straight runs around the two wheels;
// either is picked by the small square in its middle.
let linkFirst = null;
const linkEnds = L => [jointPoint(L.J1), jointPoint(L.J2)];
function linkMid(L) { const [a, b] = linkEnds(L); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function linkNear(fx, fy, reach) {
  let best = null, bd = reach;
  for (const L of links) { const [x, y] = linkMid(L), d = Math.hypot(x - fx, y - fy); if (d <= bd) { bd = d; best = L; } }
  return best;
}
function linkName(L) {
  return (L.J1.kind === 'slider') !== (L.J2.kind === 'slider') ? 'Rack and pinion' : L.kind === 'gear' ? 'Gear' : 'Belt';
}
function drawLinks() {
  for (const L of links) {
    const [[x1, y1], [x2, y2]] = linkEnds(L), chosen = sel && sel.link === L;
    const col = chosen ? SEL : L.cap && L.load / L.cap > 0.85 ? LOAD_RED : L.cap && L.load / L.cap > 0.5 ? LOAD_AMBER : JCOL[L.kind];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    octx.strokeStyle = col; octx.lineWidth = chosen ? 2.5 : 1.8;
    if (L.kind === 'belt' && L.J1.kind !== 'slider' && L.J2.kind !== 'slider') {
      const r1 = Math.min(wheelR(L.J1.A), 12), r2 = Math.min(wheelR(L.J2.A), 12);
      for (const s of [1, -1]) {
        octx.beginPath();
        octx.moveTo((x1 + nx * r1 * s) * OS, (y1 + ny * r1 * s) * OS);
        octx.lineTo((x2 + nx * r2 * s) * OS, (y2 + ny * r2 * s) * OS);
        octx.stroke();
      }
    } else {
      octx.beginPath(); octx.moveTo(x1 * OS, y1 * OS); octx.lineTo(x2 * OS, y2 * OS); octx.stroke();
      // teeth
      const n = Math.max(2, Math.floor(len / 2.5));
      octx.beginPath();
      for (let k = 1; k < n; k++) {
        const t = k / n, px = x1 + dx * t, py = y1 + dy * t;
        octx.moveTo((px - nx * 0.8) * OS, (py - ny * 0.8) * OS); octx.lineTo((px + nx * 0.8) * OS, (py + ny * 0.8) * OS);
      }
      octx.stroke();
    }
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    octx.fillStyle = '#0b0f14'; octx.fillRect(mx * OS - 4.5, my * OS - 4.5, 9, 9);
    octx.lineWidth = 2; octx.strokeRect(mx * OS - 4.5, my * OS - 4.5, 9, 9);
  }
  if (linkFirst && jrecs.includes(linkFirst)) {
    const [x, y] = jointPoint(linkFirst);
    ring(x, y, 9, JCOL[tool] || SEL, 2);
    if (hoverX >= 0) {
      octx.setLineDash([4, 4]); octx.strokeStyle = JCOL[tool] || SEL; octx.lineWidth = 1.5;
      octx.beginPath(); octx.moveTo(x * OS, y * OS); octx.lineTo(hoverFX * OS, hoverFY * OS); octx.stroke();
      octx.setLineDash([]);
    }
  }
}
function pickForLink(kind, fx, fy) {
  const L0 = linkNear(fx, fy, 1.6);
  if (L0 && !linkFirst) { select({ link: L0 }); setHint(linkName(L0) + ' selected. Change it in the panel.'); return; }
  const jn = jointNear(fx, fy, 2.5, true);
  if (!jn || !linkable(jn)) { setHint(jn ? 'A ' + jn.kind + ' cannot turn: link hinges, motors or sliders.' : 'Click on a hinge, motor or slider.'); return; }
  if (kind === 'belt' && jn.kind === 'slider') { setHint('A belt goes round two wheels. For a slider, use a gear: that makes a rack and pinion.'); return; }
  if (!linkFirst || !jrecs.includes(linkFirst)) { linkFirst = jn; setHint('Now click the ' + (kind === 'gear' ? 'hinge, motor or slider' : 'hinge or motor') + ' it drives. Esc to stop.'); return; }
  if (jn === linkFirst) { linkFirst = null; setHint(toolHint(kind)); return; }
  if (links.some(L => (L.J1 === linkFirst && L.J2 === jn) || (L.J2 === linkFirst && L.J1 === jn))) { setHint('Those two are already linked.'); linkFirst = null; return; }
  const L = makeLink(kind, linkFirst, jn);
  linkFirst = null;
  select({ link: L });
  setHint(linkName(L) + ' made. Set its ratio in the panel.');
}

function drawMagnets() {
  octx.save();
  if (view === 5) {
    const sources = fieldSources();
    octx.strokeStyle = '#82f6ed';
    octx.lineWidth = 1.6;
    for (let y=4; y<H; y+=7) for (let x=4; x<W; x+=7) {
      const [bx,by] = fieldAt(sources,x*S,y*S), strength = Math.hypot(bx,by);
      if (strength < 0.002) continue;
      octx.save();
      octx.translate(x*OS,y*OS);
      octx.rotate(Math.atan2(by,bx));
      octx.globalAlpha = Math.min(1, Math.pow(strength,0.4)*2);
      octx.beginPath();
      octx.moveTo(-8,0); octx.lineTo(8,0);
      octx.moveTo(3,-4); octx.lineTo(8,0); octx.lineTo(3,4);
      octx.stroke();
      octx.restore();
    }
  }
  for (const rb of bodies.values()) if (rb.magnet) {
    const m = dipole(rb);
    octx.save();
    octx.translate(m.x*OS/S,m.y*OS/S);
    octx.rotate(Math.atan2(m.v,m.u));
    const length = Math.max(9, Math.min(40,rb.w*OS*0.4));
    octx.fillStyle = '#528cff'; octx.fillRect(-length,-4,length,8);
    octx.fillStyle = '#ff5555'; octx.fillRect(0,-4,length,8);
    octx.restore();
  }
  octx.restore();
}
const powerMark = { [AC]:'∿', [BATTERY]:'±', [RESISTOR]:'R', [INDUCTOR]:'L', [CAPACITOR]:'C', [WINDING]:'W', [POWER_PUMP]:'D' };
function powerAt(x,y) {
  for (let r=0;r<=2;r++) for (let dx=-r;dx<=r;dx++) for (let dy=-r;dy<=r;dy++) {
    if (x+dx<0 || x+dx>=W) continue;
    const i = (y+dy)*W+x+dx;
    if (fan[i]>CABLE) return i;
  }
  return -1;
}
function drawPower() {
  const g = octx;
  g.save();
  g.font = 'bold 14px Consolas, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i=0;i<N;i++) if (arc[i]) {
    g.save();
    g.translate((i%W+0.5)*OS,(Math.floor(i/W)+0.5)*OS);
    if (fan[i-W]===CABLE && fan[i+W]===CABLE) g.rotate(Math.PI/2);
    const glow=g.createRadialGradient(0,0,1,0,0,27);
    glow.addColorStop(0,'#e5fdff'); glow.addColorStop(.3,'#669affae'); glow.addColorStop(1,'#495cff00');
    g.fillStyle=glow; g.fillRect(-27,-27,54,54);
    g.strokeStyle='#efffff'; g.lineWidth=2;
    g.beginPath(); g.moveTo(-12,0);
    for (let j=-9;j<=9;j+=3) g.lineTo(j,Math.sin(frameNo*2+j*3)*7);
    g.lineTo(12,0); g.stroke(); g.restore();
  }
  for (let i=0;i<N;i++) if (fan[i]>CABLE) {
    const d = fan[i], dir = ddir[i] || 1;
    const x = (i%W+0.5)*OS, y = (Math.floor(i/W)+0.5)*OS;
    const color = d===BREAKER ? (dset[i] ? '#6eecac' : '#ff7777') :
      d===WINDING ? '#ffad65' : d===RESISTOR ? '#ffd264' : '#7de6ed';
    g.save(); g.translate(x,y);
    if (d===WINDING && type[i]===ID.Fe && st[i]===STATIC && view!==2) {
      g.save();
      if (dir<=2) g.rotate(Math.PI/2);
      const turns=Math.min(18,Math.ceil(dset[i]/2));
      g.lineWidth=4; g.lineCap='round';
      for (let k=1;k<=turns;k++) {
        const offset=(k%2 ? -1 : 1)*(10+Math.ceil(k/2)*6);
        g.beginPath(); g.moveTo(-17,offset-2); g.lineTo(17,offset+2);
        g.strokeStyle=k%2 ? '#f1a55e' : '#cf804a'; g.stroke();
      }
      g.restore();
    }
    if (d===BATTERY) {
      g.fillStyle='#4f343c'; g.fillRect(-11,15,22,4);
      g.fillStyle=charge(i)>.2 ? '#70e5b3' : '#ff786e'; g.fillRect(-11,15,22*charge(i),4);
    }
    g.fillStyle = '#111c28'; g.strokeStyle = sel?.cells?.[0]===i ? '#fff' : color;
    g.lineWidth = 1.6; g.beginPath(); g.roundRect(-10,-10,20,20,4); g.fill(); g.stroke();
    g.fillStyle = color;
    g.fillText(d===BREAKER ? (dset[i] ? '━' : '/') : powerMark[d],0,0);
    g.rotate([0,0,Math.PI,-Math.PI/2,Math.PI/2][dir]);
    g.beginPath(); g.moveTo(10,-4); g.lineTo(16,0); g.lineTo(10,4); g.fill();
    g.restore();
  }
  if (tool==='move' && zoom===1 && (preset==='transformer' || preset==='overload')) {
    g.font='bold 13px Consolas, monospace';
    const tag=(x,y,t,c='#b7cddd')=>{ g.fillStyle=c; g.fillText(t,x*OS,y*OS); };
    if (preset==='transformer' && fan[83*W+92]===WINDING && fan[83*W+148]===WINDING) {
      tag(58,35,'PRIMARY'); tag(182,35,'SECONDARY');
      tag(40,82,dset[83*W+25]+' V AC');
      tag(201,82,dset[83*W+215]+' Ω','#ffd264');
      tag(75,83,dset[83*W+92]+' turns','#ffae6e');
      tag(166,83,dset[83*W+148]+' turns','#ffae6e');
      tag(120,82,'IRON CORE');
      tag(120,90,'Fe','#8fa4b5');
      tag(182,49,dset[42*W+182] ? 'Closed' : 'Open','#83e4c5');
    } else if (preset==='overload') {
      tag(62,35,'OVERLOAD'); tag(178,35,'AIR GAP');
      for (const x of [24,140]) tag(x+13,83,dset[83*W+x]+' V');
      for (const x of [100,216]) tag(x-12,83,dset[83*W+x]+' Ω','#ffd264');
      const link=124*W+62;
      tag(62,116,fan[link]===CABLE ? (dset[link] ? 'Thin cable' : 'Cable') : 'Open circuit','#ffba6d');
      tag(178,113,arc[124*W+178] ? 'Arc' : 'One cell','#9fc7ff');
    }
  }
  if (preset === 'alternator' && tool === 'move' && zoom === 1 && fan[51*W+186] === BREAKER) {
    g.font = 'bold 13px Consolas, monospace';
    const tag = (x,y,t,color='#a6bed0') => { g.fillStyle=color; g.fillText(t,x*OS,y*OS); };
    tag(24,44,dset[83*W+24]+' V AC');
    tag(46,65,dset[66*W+55]+' mF');
    tag(84,125,'MOTOR','#ffad65'); tag(156,125,'GENERATOR','#ffad65');
    tag(186,44,dset[51*W+186] ? 'CLOSED' : 'OPEN','#7de6ed');
    tag(207,76,dset[83*W+216]+' Ω','#ffd264');
    tag(120,73,'BELT');
  }
  g.restore();
}
function drawOverlay() {
  octx.clearRect(0, 0, over.width, over.height);
  if (gridOn && view === 0) drawGrid();
  drawArrows();
  drawLinks();
  drawMagnets();
  for (const rec of jrecs) {
    const [x, y] = jointPoint(rec);
    const chosen = sel && sel.rec === rec;
    if (rec.kind === 'spring') {
      const [a, b] = springEnds(rec);
      zigzag(a.x / S, a.y / S, b.x / S, b.y / S, chosen ? SEL : jointColor(rec, JCOL.spring), chosen ? 2.5 : 1.8);
      for (const p of [a, b]) { octx.beginPath(); octx.arc(p.x / S * OS, p.y / S * OS, 3, 0, Math.PI * 2); octx.fillStyle = chosen ? SEL : JCOL.spring; octx.fill(); }
      continue;
    }
    if (rec.kind === 'slider') {
      const a = rec.j.getAnchorA(), ax = rec.j.getBodyA().getWorldVector(rec.j.getLocalAxisA());
      const tx = a.x / S, ty = a.y / S, L = 14;
      octx.beginPath();
      octx.moveTo((tx - ax.x * L) * OS, (ty - ax.y * L) * OS);
      octx.lineTo((tx + ax.x * L) * OS, (ty + ax.y * L) * OS);
      octx.setLineDash([6, 4]);
      octx.lineWidth = 2;
      octx.strokeStyle = chosen ? SEL : jointColor(rec, JCOL.slider);
      octx.stroke();
      octx.setLineDash([]);
      octx.fillStyle = '#0b0f14';
      octx.fillRect(x * OS - 5, y * OS - 5, 10, 10);
      octx.lineWidth = 2.5;
      octx.strokeStyle = chosen ? SEL : jointColor(rec, JCOL.slider);
      octx.strokeRect(x * OS - 5, y * OS - 5, 10, 10);
      continue;
    }
    if (rec.kind === 'weld') {
      octx.beginPath();
      octx.moveTo(x * OS, y * OS - 6); octx.lineTo(x * OS + 6, y * OS); octx.lineTo(x * OS, y * OS + 6); octx.lineTo(x * OS - 6, y * OS); octx.closePath();
      octx.fillStyle = '#0b0f14'; octx.fill();
      octx.lineWidth = 2.5; octx.strokeStyle = chosen ? SEL : jointColor(rec, JCOL.weld); octx.stroke();
      if (chosen) ring(x, y, 10, SEL, 1.5);
      continue;
    }
    octx.beginPath();
    octx.arc(x * OS, y * OS, 5, 0, Math.PI * 2);
    octx.fillStyle = '#0b0f14';
    octx.fill();
    ring(x, y, 5, chosen ? SEL : jointColor(rec, JCOL[rec.kind]), 2.5);
    if (chosen) ring(x, y, 9, SEL, 1.5);
    if (rec.kind === 'motor') {
      const ang = rec.A.b.getAngle();
      octx.beginPath();
      octx.moveTo(x * OS, y * OS);
      octx.lineTo(x * OS + Math.cos(ang) * 5, y * OS + Math.sin(ang) * 5);
      octx.strokeStyle = chosen ? SEL : JCOL.motor;
      octx.lineWidth = 2;
      octx.stroke();
    }
  }
  if (down && shape) {
    // the line or rectangle about to be drawn
    const [x1, y1] = shapeEnd();
    octx.fillStyle = 'rgba(232,238,245,0.35)';
    octx.strokeStyle = '#e8eef5';
    if (shape.kind === 'rect') {
      const x0 = Math.min(shape.x0, x1), y0 = Math.min(shape.y0, y1);
      const w = (Math.abs(x1 - shape.x0) + 1) * OS, h = (Math.abs(y1 - shape.y0) + 1) * OS;
      octx.lineWidth = 1.5;
      octx.fillRect(x0 * OS, y0 * OS, w, h);
      octx.strokeRect(x0 * OS, y0 * OS, w, h);
    } else {
      octx.beginPath();
      octx.moveTo((shape.x0 + 0.5) * OS, (shape.y0 + 0.5) * OS);
      octx.lineTo((x1 + 0.5) * OS, (y1 + 0.5) * OS);
      octx.lineCap = 'round';
      octx.lineWidth = (DEV_TOOLS[tool] === CABLE ? 1 : Math.max(1, 2 * brush - 1)) * OS;
      octx.strokeStyle = 'rgba(232,238,245,0.45)';
      octx.stroke();
      octx.lineCap = 'butt';
    }
  }
  if (down && tool === 'block') {
    const x0 = Math.min(dragX, lastX), y0 = Math.min(dragY, lastY);
    const w = (Math.abs(dragX - lastX) + 1) * OS, h = (Math.abs(dragY - lastY) + 1) * OS;
    octx.fillStyle = 'rgba(183,198,214,0.35)';
    octx.strokeStyle = '#b7c6d6';
    octx.lineWidth = 1.5;
    octx.fillRect(x0 * OS, y0 * OS, w, h);
    octx.strokeRect(x0 * OS, y0 * OS, w, h);
  }
  if (drag && drag.mode === 'spring') zigzag(drag.x, drag.y, drag.cx, drag.cy, JCOL.spring, 1.5);
  if (drag && drag.mode === 'slider') {
    const ax = sliderAxis(drag);
    const L = 14;
    octx.beginPath();
    octx.moveTo((drag.x - ax.x * L) * OS, (drag.y - ax.y * L) * OS);
    octx.lineTo((drag.x + ax.x * L) * OS, (drag.y + ax.y * L) * OS);
    octx.setLineDash([6, 4]);
    octx.lineWidth = 2;
    octx.strokeStyle = JCOL.slider;
    octx.stroke();
    octx.setLineDash([]);
  }
  drawPower();
  drawClipOverlay();
  drawLayerView();
  if (!down && snap && (tool === 'hinge' || tool === 'motor' || tool === 'weld' || tool === 'slider' || tool === 'spring')) {
    if (snap.joint) ring(snap.x, snap.y, 10, SEL, 1.5, true);
    else ring(snap.x, snap.y, 5, JCOL[tool], 1.5, true);
  }
}

function pointAt(ev) {
  const r = canvas.getBoundingClientRect();
  const s = Math.min(r.width / W, r.height / H);
  const ox = (r.width - W * s) / 2, oy = (r.height - H * s) / 2;
  const fx = (ev.clientX - r.left - ox) / s, fy = (ev.clientY - r.top - oy) / s;
  return [Math.max(0, Math.min(W - 0.01, fx)), Math.max(0, Math.min(H - 0.01, fy))];
}

// Parts need a material that is a solid block at room temperature; anything else falls back to iron.
function partMat() {
  const m = MATS[curMat], s = stateAt(m, AMBIENT);
  return !m.fixed && !m.special && (s === STATIC || s === POWDER) ? curMat : ID.Fe;
}

const BRUSHED = { core: 1, thin: 1, cable: 1, brush: 1, part: 1, fire: 1, heat: 1, cool: 1, fan: 1, erase: 1, contact: 1, wire: 1, plug: 1, injector: 1, valve: 1, switch: 1, heater: 1, sensor: 1, inverter: 1, pickup: 1, coil: 1, pump: 1, electrode: 1, source: 1, drain: 1 };
const toolAlloy = () => curAlloy && (tool === 'brush' || tool === 'part' || tool === 'block') ? curAlloy : null;
let erasePowerOnly = false;
function dab(x, y) {
  if (tool==='erase' && erasePowerOnly) {
    if (fan[y*W+x]<CABLE) return;
    const i=y*W+x;
    fan[i]=0; ddir[i]=0; dset[i]=0; dcount[i]=0; lit[i]=0; excess[i]=arc[i]=0;
    return;
  }
  paint(x, y, tool, DEV_TOOLS[tool] === CABLE ? 0 : brush - 1, toolMat(), false, toolAlloy()); }
function stroke(x0, y0, x1, y1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  if (DEV_TOOLS[tool] === CABLE) {
    let x = x0, y = y0;
    dab(x,y);
    for (let k=1;k<=n;k++) {
      x = Math.round(x0+(x1-x0)*k/n); dab(x,y);
      y = Math.round(y0+(y1-y0)*k/n); dab(x,y);
    }
    return;
  }
  for (let k = 0; k <= n; k++) dab(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n));
}

const hintEl = document.getElementById('hint');
const readoutEl = document.getElementById('readout');
function setHint(text) { hintEl.textContent = text; }

function sliderAxis(d) {
  const dx = d.cx - d.x, dy = d.cy - d.y;
  if (Math.hypot(dx, dy) < 2) return longAxis(d.A);
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(dy, dx) / step) * step;
  return planck.Vec2(Math.cos(a), Math.sin(a));
}

// ---------- selection and the inspector ----------
const ins = document.getElementById('inspector');
const insTitle = document.getElementById('insTitle');
const insSub = document.getElementById('insSub');
const insKind = document.getElementById('insKind');
const insMotor = document.getElementById('insMotor');
const insRotate = document.getElementById('insRotate');
const insSpeed = document.getElementById('insSpeed');
const insStrength = document.getElementById('insStrength');
const RPM = 60 / (2 * Math.PI);

const devMask = new Uint8Array(N);
function select(next) {
  if (sel && sel.dev) for (const c of sel.cells) devMask[c] = 0;
  sel = next;
  if (sel && sel.dev) for (const c of sel.cells) devMask[c] = 1;
  showInspector();
  startInfo();
}
// A device is every touching cell of the same kind: a valve, an injector line, a switch.
function devName(i) {
  const d = fan[i];
  if (d === VALVE) return 'Valve ' + dset[i] + '%';
  if (d === INJECTOR) return 'Injector ' + dset[i] + '/frame';
  if (d === SWITCH) return 'Switch ' + (dset[i] ? 'on' : 'off');
  if (d === HEATER) return 'Heater ' + dset[i] * 10 + ' °C';
  const face = ['', 'right', 'left', 'up', 'down'][ddir[i] || 1];
  if (d === SENSE_T) return 'Heat sensor ' + dset[i] * 10 + ' °C';
  if (d === SENSE_P) return 'Pressure sensor ' + (dset[i] / 10).toFixed(1) + ' atm';
  if (d === SENSE_C) return 'Touch sensor';
  if (d === INVERTER) return 'Inverter facing ' + face;
  if (d === CABLE) return (dset[i] ? 'Thin' : 'Cable')+' '+amps[i].toFixed(2)+' A · '+Math.round(AMBIENT+excess[i])+' °C';
  if (d > CABLE) return DEV_NAME[d] + ' ' + branchText(i);
  if (d === PICKUP) return 'Pickup ' + face + ', ' + dset[i] + ' turns, ' + emf[i].toFixed(2) + ' V';
  if (d === COIL) return 'Field coil ' + face + ', strength ' + dset[i];
  if (d === PUMP) return 'Pump facing ' + face + ', ' + dset[i] + '/frame';
  if (d === ELECTRODE) return 'Electrode';
  if (d === SOURCE) return 'Source' + (dmat[i] ? ' of ' + MATS[dmat[i]].name.toLowerCase() : '') + ', ' + dset[i] + '%';
  if (d === DRAIN) return 'Drain';
  return ['Contact', 'Wire', 'Spark plug'][d - CONTACT];
}
function deviceAt(x, y) {
  for (let r = 0; r <= 1; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
    const i = ny * W + nx, d = fan[i];
    if (d < INJECTOR || d === CABLE) continue;   // (contacts, wire and plugs have nothing to set)
    if (d > CABLE) return { dev:d, cells:[i] };
    const cells = [i], seen = new Set(cells);
    for (let h = 0; h < cells.length; h++) {
      const c = cells[h], cx = c % W, cy = (c / W) | 0;
      for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) {
        const qx = cx + ex, qy = cy + ey;
        if (qx < 0 || qx >= W || qy < 0 || qy >= H) continue;
        const q = qy * W + qx;
        if (fan[q] === d && dset[q] === dset[i] && ddir[q] === ddir[i] && dmat[q] === dmat[i] && !seen.has(q)) { seen.add(q); cells.push(q); }   // same kind, same setting
      }
    }
    return { dev: d, cells };
  }
  return null;
}

function speedText(rpm) {
  if (rpm === 0) return 'holds still';
  return Math.abs(rpm) + ' rpm ' + (rpm > 0 ? 'clockwise' : 'anticlockwise');
}

const insDev = document.getElementById('insDev');
const insDevLabel = document.getElementById('insDevLabel');
const insDevRange = document.getElementById('insDevRange');
const insDevNum = document.getElementById('insDevNum');
const insSwitch = document.getElementById('insSwitch');
const insSense = document.getElementById('insSense'), insDir = document.getElementById('insDir'), insSpring = document.getElementById('insSpring');
const DEV_MAX = { [BATTERY]: 48, [AC]: 48, [BREAKER]: 1, [RESISTOR]: 255, [CAPACITOR]: 255, [INDUCTOR]: 255, [WINDING]: 50, [POWER_PUMP]: 255, [PICKUP]: 50, [COIL]: 50, [SOURCE]: 100, [VALVE]: 100, [INJECTOR]: 40, [HEATER]: 2550, [SENSE_T]: 2550, [SENSE_P]: 25.5, [PUMP]: 20 };
// what is stored is the shown value divided by this: heaters and heat sensors in tens of degrees, pressure in tenths of an atmosphere
const DEV_SCALE = { [HEATER]: 10, [SENSE_T]: 10, [SENSE_P]: 0.1 };
const DEV_NAME = { [BATTERY]: 'Battery', [AC]: 'AC supply', [BREAKER]: 'Breaker', [RESISTOR]: 'Resistor', [CAPACITOR]: 'Capacitor', [INDUCTOR]: 'Inductor', [WINDING]: 'Winding', [POWER_PUMP]: 'Drive', [PICKUP]: 'Pickup', [COIL]: 'Field coil', [SOURCE]: 'Source', [DRAIN]: 'Drain', [VALVE]: 'Valve', [INJECTOR]: 'Injector', [HEATER]: 'Heater', [SWITCH]: 'Switch', [SENSE_T]: 'Heat sensor', [SENSE_P]: 'Pressure sensor', [SENSE_C]: 'Touch sensor', [INVERTER]: 'Inverter', [PUMP]: 'Pump', [ELECTRODE]: 'Electrode' };
const DEV_LABEL = { [BATTERY]: 'DC voltage (V)', [AC]: 'Peak voltage (V)', [RESISTOR]: 'Resistance (Ω)', [CAPACITOR]: 'Capacitance (mF)', [INDUCTOR]: 'Inductance (mH)', [WINDING]: 'Turns', [POWER_PUMP]: 'Resistance (Ω)', [PICKUP]: 'Turns per loop', [COIL]: 'Strength', [SOURCE]: 'Fills its cells, % a frame', [VALVE]: 'Opens to, %', [HEATER]: 'Holds at, °C', [INJECTOR]: 'Puffs per frame', [SENSE_T]: 'Trips at, °C', [SENSE_P]: 'Trips at, atm', [PUMP]: 'Cells per frame' };
const POWER_HELP = {
  [BATTERY]: '120 C capacity, 0.5 Ω internal resistance. Remove and replace a depleted battery.',
  [AC]: 'Sine wave at 0.5 Hz with 0.5 Ω internal resistance.',
  [BREAKER]: 'Click with Move to open or close the circuit.',
  [WINDING]: 'Windings share flux through air or a continuous iron core. Values below are for air.',
  [RESISTOR]: 'Lower resistance usually draws more current and increases generator braking.',
  [CAPACITOR]: 'Stores charge. Voltage changes as current flows.',
  [INDUCTOR]: 'Stores magnetic energy and opposes changes in current. Series resistance is 0.1 Ω.',
  [POWER_PUMP]: 'Absorbs power and pulses adjacent control devices. Full duty at 0.25 W.'
};
const powerMin = d => [RESISTOR,CAPACITOR,INDUCTOR,WINDING,POWER_PUMP].includes(d) ? 1 : 0;
function branchText(i) {
  const v = volts[i], a = amps[i];
  return v.toFixed(2)+' V · '+a.toFixed(3)+' A · '+(v*a).toFixed(2)+' W';
}
function updatePower() {
  const panel=document.getElementById('powerMeter');
  panel.hidden=true;
  if (tool!=='move' || zoom!==1) return;
  let rows;
  if (preset==='transformer') {
    const a=83*W+92, b=83*W+148, load=83*W+215;
    if (fan[a]!==WINDING || fan[b]!==WINDING) return;
    rows=[['PRIMARY',volts[a],'V'],['SECONDARY',volts[b],'V'],['LOAD CURRENT',amps[load],'A'],['LOAD POWER',amps[load]*volts[load],'W']];
  } else if (preset==='overload') {
    const a=83*W+24, b=83*W+140, link=124*W+62;
    if (fan[a]!==BATTERY || fan[b]!==BATTERY) return;
    rows=[['LEFT BATTERY',100*charge(a),'%'],['LINK TEMPERATURE',fan[link]===CABLE ? AMBIENT+excess[link] : null,'°C'],
      ['RIGHT BATTERY',100*charge(b),'%'],['GAP CURRENT',amps[b],'A']];
  } else if (preset==='alternator') {
    const load=83*W+216, gen=78*W+156;
    if (fan[load]!==RESISTOR || fan[gen]!==WINDING) return;
    const rotor=bodies.get(bid[83*W+156]);
    rows=[['SHAFT SPEED',rotor ? Math.abs(rotor.b.getAngularVelocity()*30/Math.PI) : null,'rpm'],
      ['GENERATOR',volts[gen],'V'],['LOAD CURRENT',amps[load],'A'],['LOAD POWER',amps[load]*volts[load],'W']];
  } else return;
  panel.hidden=false;
  rows.forEach(([key,value,unit],j)=>{
    const cell=panel.children[j];
    cell.firstElementChild.textContent=key;
    cell.lastElementChild.textContent=value===null ? '—' : value.toFixed(unit==='A'?3:unit==='V'||unit==='W'?2:1)+' '+unit;
  });
}
function showInspector() {
  if (!sel) { ins.hidden = true; return; }
  ins.hidden = false;
  ins.classList.toggle('powerSelection', sel.dev >= CABLE);
  ins.classList.toggle('leftSelection', sel.dev >= CABLE && sel.cells[0]%W > W/2);
  insDev.hidden = true; insSwitch.hidden = true; insSense.hidden = true; insDir.hidden = true; insSpring.hidden = true; insSource.hidden = true; insDrain.hidden = true;
  if (sel.dev) {
    const d = sel.dev, v = dset[sel.cells[0]];
    insLink.hidden = true; insLayers.hidden = true;
    insKind.hidden = true; insMotor.hidden = true; insRotate.hidden = true;
    if (d===CABLE) {
      insTitle.textContent=v===1 ? 'Thin cable' : 'Cable';
      insSub.textContent='Copper melts at 1085 °C. Current is the largest incoming or outgoing segment current. Paint Cable or Thin cable here to change the gauge.';
      document.getElementById('insDelete').textContent='Cut cable';
      return;
    }
    insTitle.textContent = DEV_NAME[d];
    insSense.hidden = !(d >= SENSE_T && d <= SENSE_C); insDir.hidden = !(d > CABLE || d === INVERTER || d === PUMP || d === PICKUP || d === COIL);
    insSense.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.sense === d ? 'true' : 'false'));
    insDir.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.face === (ddir[sel.cells[0]] || 1) ? 'true' : 'false'));
    insSub.textContent = (d > CABLE ? POWER_HELP[d] : d === VALVE ? 'Solid while unpowered. Opens this far while its circuit is live.'
      : d === HEATER ? 'Holds whatever it is in at this temperature while its circuit is live, heating or cooling it.'
      : d === SENSE_T ? 'Powers its circuit while it is at least this hot.'
      : d === SENSE_P ? 'Powers its circuit while the gas on it is at least at this pressure.'
      : d === SENSE_C ? 'Powers its circuit while anything but air is on it: a part, a powder, a liquid or a gas.'
      : d === INVERTER ? 'Powers the wire in front of it whenever the wire behind it is not powered.'
      : d === PICKUP ? 'Changing magnetic flux induces voltage. Either polarity powers the circuit at 0.5 V. Each pickup has an internal load.'
      : d === COIL ? 'While powered, the coil creates a magnetic field. Reverse its direction to swap poles.'
      : d === PUMP ? 'Pushes liquid the way it faces while its circuit is live. Nothing flows back through it.'
      : d === ELECTRODE ? 'Splits a liquid compound touching it into its elements while its circuit is live.'
      : d === SOURCE ? 'Keeps making a material in its empty cells. Wired into a circuit, it runs only while the circuit is live.'
      : d === DRAIN ? 'Takes away what reaches it. Wired into a circuit, it runs only while the circuit is live.'
      : d === INJECTOR ? 'Sprays this many puffs a frame while its circuit is live, from whatever its line touches in the tank.'
      : 'While on, everything wired to it is live.') + ' ' + sel.cells.length + (sel.cells.length === 1 ? ' cell' : ' cells') + '.';
    if (d > CABLE) insSub.textContent = POWER_HELP[d] + (d===WINDING ? ' '+(1+v/10).toFixed(1)+' Ω, '+(10+v*v)+' mH.' : '');
    if (d === DRAIN) {
      insDrain.hidden = false;
      insDrain.querySelectorAll('[data-drain]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.drain === v ? 'true' : 'false'));
      showDrainCount();
    } else if (d === SENSE_C || d === INVERTER || d === ELECTRODE) {
      // nothing to set but the kind and the way it faces
    } else if (d === SWITCH || d === BREAKER) {
      insSwitch.hidden = false;
      insSwitch.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (+b.dataset.on === (v ? 1 : 0)) ? 'true' : 'false'));
    } else {
      insDev.hidden = false;
      if (d === SOURCE) showSourceWhat();
      insDevLabel.textContent = DEV_LABEL[d];
      const sc = DEV_SCALE[d] || 1;
      insDevRange.min = powerMin(d);
      insDevRange.max = DEV_MAX[d];
      insDevRange.step = sc;
      insDevRange.value = v * sc;
      insDevNum.value = sc < 1 ? (v * sc).toFixed(1) : v * sc;
    }
    document.getElementById('insDelete').textContent = 'Remove ' + insTitle.textContent.toLowerCase();
    return;
  }
  insLink.hidden = true; insLayers.hidden = !(sel.rb || sel.group);
  if (sel.rb || sel.group) showLayers();
  if (sel.group) {
    const n = sel.group.length;
    insTitle.textContent = n + (n === 1 ? ' part' : ' parts') + ' selected';
    insSub.textContent = 'In the box you drew. Set their layers together here.';
    insKind.hidden = true; insMotor.hidden = true; insRotate.hidden = true;
    document.getElementById('insDelete').textContent = 'Delete ' + (n === 1 ? 'part' : 'parts');
    return;
  }
  if (sel.link) {
    const L = sel.link, rack = (L.J1.kind === 'slider') !== (L.J2.kind === 'slider');
    insKind.hidden = true; insMotor.hidden = true; insRotate.hidden = true; insLink.hidden = false;
    insTitle.textContent = linkName(L);
    insSub.textContent = rack ? 'The slider moves as the wheel turns' : L.kind === 'gear' ? 'The second turns the other way' : 'The second turns the same way';
    insLinkKind.hidden = rack;
    insLinkKind.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.link === L.kind ? 'true' : 'false'));
    insRatioLabel.textContent = rack ? 'Cells it slides per turn' : 'Ratio, turns of the first : one of the second';
    insRatio.value = +L.ratio.toFixed(3);
    insRatioNote.textContent = rack ? 'Started from the edge of the wheel.' : 'Started from the sizes of the two parts: ' + (L.ratio > 1 ? 'the second turns ' + fmt(L.ratio, 2) + '× slower' : L.ratio < 1 ? 'the second turns ' + fmt(1 / L.ratio, 2) + '× faster' : 'both turn at the same speed') + '.';
    document.getElementById('insDelete').textContent = 'Delete ' + linkName(L).toLowerCase();
    return;
  }
  if (sel.rb) {
    const m = MATS[sel.rb.mat];
    const n = sel.rb.occ.reduce((a, v) => a + v, 0);
    const joints = jrecs.filter(r => r.A === sel.rb || r.B === sel.rb).length;
    insTitle.textContent = partName(sel.rb) + ' part';
    insSub.textContent = Math.round(partStrength(sel.rb)) + ' MPa, ' + (isBrittle(sel.rb.mat, sel.rb.sol, sel.rb.sx) ? 'brittle' : 'tough') + ' · melts at ' + Math.round(meltWith(sel.rb.mat, sel.rb.sx)) + ' °C · ' + n + ' cells' + (joints ? ' · ' + joints + (joints === 1 ? ' joint' : ' joints') : '');
    insKind.hidden = true; insMotor.hidden = true; insRotate.hidden = false;
    document.getElementById('insDelete').textContent = 'Delete part';
    return;
  }
  const rec = sel.rec;
  if (rec.kind === 'spring') {
    insTitle.textContent = 'Spring';
    insSub.textContent = jointSub(rec);
    insRotate.hidden = true; insKind.hidden = true; insMotor.hidden = true; insSpring.hidden = false;
    document.getElementById('insHz').value = +rec.hz.toFixed(2);
    document.getElementById('insDamp').value = +rec.damp.toFixed(2);
    document.getElementById('insLen').value = +rec.len.toFixed(1);
    document.getElementById('insDelete').textContent = 'Delete spring';
    return;
  }
  insTitle.textContent = rec.kind === 'slider' ? 'Slider' : rec.kind === 'motor' ? 'Motor' : rec.kind === 'weld' ? 'Weld' : 'Hinge';
  insSub.textContent = jointSub(rec);
  insRotate.hidden = true;
  insKind.hidden = rec.kind === 'slider';
  insKind.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === rec.kind ? 'true' : 'false'));
  insMotor.hidden = rec.kind !== 'motor';
  showMotorValues(rec);
  document.getElementById('insDelete').textContent = 'Delete joint';
}

const insLink = document.getElementById('insLink'), insLinkKind = document.getElementById('insLinkKind');
const insRatio = document.getElementById('insRatio'), insRatioLabel = document.getElementById('insRatioLabel'), insRatioNote = document.getElementById('insRatioNote');
insLinkKind.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  if (!sel || !sel.link || sel.link.kind === b.dataset.link) return;
  const L = sel.link, nl = makeLink(b.dataset.link, L.J1, L.J2, L.ratio);
  removeLink(L);
  select({ link: nl });
}));
insRatio.addEventListener('change', () => {
  if (!sel || !sel.link) return;
  const v = Number(insRatio.value.trim());
  if (v > 0 && Number.isFinite(v)) setLinkRatio(sel.link, v);
  else setHint('The ratio needs a number above zero.');
  showInspector();
});
insRatio.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') insRatio.blur(); });
insKind.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  if (!sel || !sel.rec) return;
  setJointKind(sel.rec, b.dataset.kind);
  showInspector(); startInfo();
}));
// Motor speed and strength: the sliders cover the everyday range, the boxes take any value.
const insSpeedNum = document.getElementById('insSpeedNum');
const insStrengthNum = document.getElementById('insStrengthNum');
const STRENGTH_DECADES = 4.3;      // the slider tops out near 20,000 engine units (about 16 MN m in real units)
function strengthFromSlider(v) {
  if (v <= 0) return 0;
  const s = Math.pow(10, v / 100 * STRENGTH_DECADES);
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(s)) - 1));
  return Math.round(s / mag) * mag;
}
function sliderFromStrength(s) { return s <= 1 ? 0 : Math.min(100, Math.log10(s) / STRENGTH_DECADES * 100); }
function tidy(v) { return v === Infinity ? 'inf' : String(Number(v.toPrecision(6))); }
function parseStrength(text) {
  const t = text.trim().toLowerCase();
  if (t === 'inf' || t === 'infinity' || t === 'infinite' || t === '\u221e') return Infinity;
  const v = Number(t);
  return t !== '' && Number.isFinite(v) && v >= 0 ? v : null;
}
function showMotorValues(rec) {
  const rpm = rec.spin * RPM;
  insSpeed.value = Math.max(-120, Math.min(120, rpm));
  insSpeedNum.value = tidy(rpm);
  insStrength.value = sliderFromStrength(rec.strength);
  insStrengthNum.value = tidy(rec.strength * MASS_SCALE);   // (in the same real units as the readouts)
  document.getElementById('insSpeedVal').textContent = rpm === 0 ? '(holds still)' : rpm > 0 ? '(clockwise)' : '(anticlockwise)';
}
function applyMotor(rpm, strength) {
  if (!sel || !sel.rec) return;
  setMotor(sel.rec, rpm / RPM, strength);
  showMotorValues(sel.rec);
}
insSpeed.addEventListener('input', () => { if (sel && sel.rec) applyMotor(+insSpeed.value, sel.rec.strength); });
insStrength.addEventListener('input', () => { if (sel && sel.rec) applyMotor(sel.rec.spin * RPM, strengthFromSlider(+insStrength.value)); });
function typedSpeed() {
  if (!sel || !sel.rec) return;
  const v = Number(insSpeedNum.value.trim());
  if (insSpeedNum.value.trim() !== '' && Number.isFinite(v)) applyMotor(v, sel.rec.strength);
  else { showMotorValues(sel.rec); setHint('Speed needs a number of turns per minute. Negative turns it anticlockwise.'); }
}
function typedStrength() {
  if (!sel || !sel.rec) return;
  const v = parseStrength(insStrengthNum.value);
  if (v !== null) applyMotor(sel.rec.spin * RPM, v / MASS_SCALE);
  else { showMotorValues(sel.rec); setHint('Strength needs a number that is zero or more, or "inf".'); }
}
insSpeedNum.addEventListener('change', typedSpeed);
insStrengthNum.addEventListener('change', typedStrength);
for (const box of [insSpeedNum, insStrengthNum]) {
  box.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') box.blur(); });
  box.addEventListener('focus', () => box.select());
}
document.getElementById('insClose').addEventListener('click', () => select(null));
function setDevice(v) {
  if (!sel || !sel.dev) return;
  const max = sel.dev === SWITCH ? 1 : DEV_MAX[sel.dev], sc = DEV_SCALE[sel.dev] || 1;
  v = Math.round(Math.max(powerMin(sel.dev), Math.min(max, v)) / sc);
  for (const c of sel.cells) dset[c] = v;
  showInspector();
}
insDevRange.addEventListener('input', () => setDevice(+insDevRange.value));
insDevNum.addEventListener('change', () => {
  const v = Number(insDevNum.value.trim());
  if (insDevNum.value.trim() !== '' && Number.isFinite(v)) setDevice(v);
  else { showInspector(); setHint('Type a number from 0 to ' + DEV_MAX[sel.dev] + '.'); }
});
insDevNum.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') insDevNum.blur(); });
insDevNum.addEventListener('focus', () => insDevNum.select());
for (const [id, lo, hi] of [['insHz', 0.05, 60], ['insDamp', 0, 1], ['insLen', 0.5, 400]]) {
  const box = document.getElementById(id);
  box.addEventListener('change', () => {
    if (!sel || !sel.rec || sel.rec.kind !== 'spring') return;
    const v = Number(box.value.trim()), r = sel.rec;
    if (box.value.trim() === '' || !Number.isFinite(v)) { showInspector(); setHint('Type a number from ' + lo + ' to ' + hi + '.'); return; }
    const c = Math.max(lo, Math.min(hi, v));
    setSpring(r, id === 'insHz' ? c : r.hz, id === 'insDamp' ? c : r.damp, id === 'insLen' ? c : r.len);
    showInspector();
  });
  box.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') box.blur(); });
  box.addEventListener('focus', () => box.select());
}
insSwitch.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setDevice(+b.dataset.on)));
// ---------- sources and drains ----------
const insSource = document.getElementById('insSource'), insDrain = document.getElementById('insDrain');
const insSourceT = document.getElementById('insSourceT');
function showSourceWhat() {
  insSource.hidden = false;
  const c = sel.cells[0], m = dmat[c];
  document.getElementById('insSourceWhat').textContent = m ? 'Makes ' + MATS[m].name.toLowerCase() + ' at ' + dtemp[c] + ' °C.' : 'Not set yet: it will make the first thing that touches it.';
  insSourceT.value = m ? dtemp[c] : '';
  insSourceT.disabled = !m;
  document.getElementById('insSourceUse').textContent = 'Make ' + (curAlloy ? MATS[curMat].name : MATS[curMat].name).toLowerCase();
}
function showDrainCount() {
  if (!sel || sel.dev !== DRAIN) return;
  let n = 0;
  for (const c of sel.cells) n += dcount[c];
  document.getElementById('insDrainCount').textContent = 'Taken in so far: ' + Math.round(n).toLocaleString() + (n === 1 ? ' cell' : ' cells') + '.';
}
// (a device is found again by its cells: dmat is part of what makes cells one device, so keep the selection's cells)
document.getElementById('insSourceUse').addEventListener('click', () => {
  if (!sel || sel.dev !== SOURCE) return;
  const m = MATS[curMat];
  if (m.special && m.special !== 'neutron') { setHint('A source cannot make ' + m.name.toLowerCase() + '.'); return; }
  setSource(sel.cells, curMat, AMBIENT);
  showInspector();
});
document.getElementById('insSourceLearn').addEventListener('click', () => {
  if (!sel || sel.dev !== SOURCE) return;
  setSource(sel.cells, 0, 0);
  showInspector();
});
insSourceT.addEventListener('change', () => {
  if (!sel || sel.dev !== SOURCE || !dmat[sel.cells[0]]) return;
  const v = Number(insSourceT.value.trim());
  if (insSourceT.value.trim() !== '' && Number.isFinite(v)) setSource(sel.cells, dmat[sel.cells[0]], Math.max(-273, Math.min(30000, v)));
  else setHint('The temperature needs a number of °C.');
  showInspector();
});
insSourceT.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') insSourceT.blur(); });
insDrain.querySelectorAll('[data-drain]').forEach(b => b.addEventListener('click', () => {
  if (!sel || sel.dev !== DRAIN) return;
  for (const c of sel.cells) dset[c] = +b.dataset.drain;
  showInspector();
}));
// a sensor changes kind in place; its setting starts over at that kind's usual value
insSense.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  if (!sel || !sel.dev) return;
  const k = +b.dataset.sense;
  for (const c of sel.cells) { fan[c] = k; dset[c] = DEV_DEFAULT[k]; }
  sel.dev = k;
  showInspector();
}));
insDir.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  if (!sel || !sel.dev) return;
  for (const c of sel.cells) ddir[c] = +b.dataset.face;
  showInspector();
}));
function deleteSelection() {
  if (!sel) return;
  if (sel.dev) { for (const c of sel.cells) { fan[c] = 0; dset[c] = 0; gate[c] = 1; excess[c]=arc[c]=dcount[c]=0; } setHint('Removed.'); select(null); return; }
  if (sel.link) { removeLink(sel.link); setHint('Link removed.'); select(null); return; }
  if (sel.group) { for (const rb of sel.group) removeBody(rb.id); setHint('Parts deleted.'); select(null); return; }
  if (sel.rb) removeBody(sel.rb.id); else removeJoint(sel.rec);
  setHint(sel.rb ? 'Part deleted.' : 'Joint deleted.');
  select(null);
}
document.getElementById('insDelete').addEventListener('click', deleteSelection);
function turnSelected(dir) {
  if (!sel || !sel.rb) return;
  const p = sel.rb.b.getPosition();
  if (!movePart(sel.rb, p.x, p.y, sel.rb.b.getAngle() + dir * Math.PI / 12)) setHint('No room to turn it there.');
}
document.getElementById('rotL').addEventListener('click', () => turnSelected(-1));
document.getElementById('rotR').addEventListener('click', () => turnSelected(1));

// ---------- the material picker ----------
const SYMS = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
  'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
function tablePos(z) {
  if (z === 1) return [1, 1];
  if (z === 2) return [1, 18];
  if (z <= 10) return [2, z - 2 <= 2 ? z - 2 : z + 8];
  if (z <= 18) return [3, z - 10 <= 2 ? z - 10 : z];
  if (z <= 36) return [4, z - 18];
  if (z <= 54) return [5, z - 36];
  if (z <= 86) return z >= 57 && z <= 71 ? [9, z - 54] : [6, z <= 56 ? z - 54 : z - 68];
  return z >= 89 && z <= 103 ? [10, z - 86] : [7, z <= 88 ? z - 86 : z - 100];
}
const palette = document.getElementById('palette');
const palInfo = document.getElementById('palInfo');
const matBtn = document.getElementById('matBtn');
const css = c => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
const degC = v => (Math.abs(v) >= 1e8 ? 'never' : v + ' °C');

function describe(m) {
  if (m.fixed) return m.name + ' · never melts, burns or moves';
  if (m.special === 'neutron') return 'Neutrons · paint them onto uranium or plutonium to start a chain reaction · water and carbon slow them down, boron swallows them';
  if (m.key === 'crude') return 'Crude oil · as it heats it gives off fuel gas (from 40 °C), gasoline (150 °C), kerosene (220 °C) and diesel (300 °C), and what is left is tar · burns · liquid at room temperature';
  if (m.burn && m.burn.self) return m.name + ' (rust and aluminium powder) · lights at ' + m.burn.at + ' °C, too hot for an ordinary flame · burns at ' + m.burn.heat + ' °C and leaves molten iron';
  let text = m.name + (m.sym ? ' (' + m.sym + ')' : '') + ' · melts ' + degC(m.melt) + ' · boils ' + degC(m.boil) + ' · ' + m.dens + ' g/cm³';
  text += ' · holds ' + m.cap.toFixed(2) + '× the heat of water';
  if (m.burn) text += ' · burns';
  if (m.wet) text += ' · reacts with water';
  const s = stateAt(m, AMBIENT);
  if (m.hal) text += ' · attacks metals';
  const n = m.nuc;
  if (n) {
    if (n.fisT) text += ' · fissile, neutrons split it';
    if (n.breed) text += ' · becomes uranium when it captures a neutron';
    else if (n.absT >= 0.15) text += ' · absorbs neutrons';
    if (n.mod) text += ' · slows neutrons down';
    if (n.sf >= 0.005) text += ' · gives off neutrons by itself';
  }
  if (m.warm) text += ' · warm from its own decay';
  if (m.decay) text += ' · decays to ' + m.decay.into.map(id => MATS[id].name.toLowerCase()).join(', ') + ', half-life ' + m.decay.half + ' s in this game';
  text += ' · ' + (s === GAS ? 'gas' : s === LIQUID ? 'liquid' : s === POWDER ? 'powder' : 'solid') + ' at room temperature';
  if (m.est) text += ' · numbers are predictions, too little has been made to measure';
  if (m.gen) text += ' · made from ' + (m.made.from || MATS[ID[m.made.A]].name.toLowerCase() + ' and ' + MATS[ID[m.made.B]].name.toLowerCase() + (m.made.act > 25 ? ' above ' + m.made.act + ' °C' : '')) + ' · properties estimated';
  return text;
}
// the details box: the name in bold, then the facts
function showInfo(text) {
  const k = text.indexOf(' · ');
  palInfo.textContent = '';
  const b = document.createElement('strong');
  b.textContent = k < 0 ? text : text.slice(0, k);
  palInfo.append(b);
  if (k >= 0) palInfo.append(text.slice(k));
}
function describeAlloy(a) {
  const h = MATS[a.h], so = MATS[a.s];
  let text = a.name + ' · ' + h.name.toLowerCase() + ' with ' + pct(a.wt) + ' ' + so.name.toLowerCase() + ' by mass · melts at about ' + Math.round(meltWith(a.h, a.x)) + ' °C';
  text += ' · boils ' + degC(h.boil) + ' · about ' + h.dens + ' g/cm³';
  if (h.burn) text += ' · burns';
  if (h.decay || so.decay) text += ' · radioactive: ' + [h, so].filter(m => m.decay).map(m => m.name.toLowerCase() + ' decays, half-life ' + m.decay.half + ' s').join(', ');
  return text;
}
function palDefault() { showInfo(curAlloy ? describeAlloy(curAlloy) : describe(MATS[curMat])); }

// ---------- filters ----------
// States go by room temperature. Several states at once show any of them; the other filters must all hold.
const METALS = new Set(['alkali', 'alkaline', 'transition', 'lanthanide', 'actinide', 'post']);
const STATE_F = ['solid', 'powder', 'liquid', 'gas'];
const palFilters = new Set();
function traits(m) {
  const s = stateAt(m, AMBIENT), n = m.nuc;
  return {
    solid: s === STATIC, powder: s === POWDER, liquid: s === LIQUID, gas: s === GAS,
    metal: METALS.has(m.family), alloy: false, compound: !m.z && !m.special && !m.fixed,
    burns: !!m.burn, reactive: !!(m.react || m.wet || m.hal || (m.burn && m.burn.self)),
    nuclear: !!(m.decay || m.warm || (n && (n.fisT || n.sf)))
  };
}
function alloyTraits(a) {
  const t = traits(MATS[a.h]), u = traits(MATS[a.s]);
  return Object.assign(t, { alloy: true, metal: true, compound: false, nuclear: t.nuclear || u.nuclear, burns: t.burns || u.burns });
}
function passes(t) {
  const states = STATE_F.filter(f => palFilters.has(f));
  if (states.length && !states.some(f => t[f])) return false;
  for (const f of palFilters) if (!STATE_F.includes(f) && !t[f]) return false;
  return true;
}

function cpdButton(m) {
  const b = palButton(m, '');
  const sw = document.createElement('span');
  sw.className = 'sw'; sw.style.background = css(m.color);
  b.append(sw, m.name + ' ' + m.sym);
  return b;
}
// compounds that have formed in this session, newest last
const madeEl = document.getElementById('made'), madeCpd = document.getElementById('madeCpd');
const madeAlloys = document.getElementById('madeAlloys'), alloyGroups = document.getElementById('alloyGroups');
const madeShown = new Set();
// The compounds discovered so far are kept by the browser between visits (by name, so they survive new
// versions of the material list), and travel in save files.
const MADE_KEY = 'powder-works-made';
function rememberMade() {
  try { localStorage.setItem(MADE_KEY, JSON.stringify([...made].filter(id => MATS[id] && MATS[id].gen).map(id => MATS[id].key))); } catch (e) {}
}
function learnMade(keys) {
  let n = 0;
  for (const k of keys || []) { const id = ID[k]; if (id !== undefined && MATS[id].gen && !made.has(id)) { made.add(id); n++; } }
  return n;
}
// any compound lying on the bench or making up a part counts as discovered
function learnFromBench() {
  let n = 0;
  for (let i = 0; i < N; i++) { const t = type[i]; if (st[i] && MATS[t].gen && !made.has(t)) { made.add(t); n++; } }
  for (const rb of bodies.values()) if (MATS[rb.mat].gen && !made.has(rb.mat)) { made.add(rb.mat); n++; }
  return n;
}
try { learnMade(JSON.parse(localStorage.getItem(MADE_KEY) || '[]')); } catch (e) {}
function showMade() {
  for (const id of made) {
    if (madeShown.has(id) || !MATS[id].gen) continue;
    madeShown.add(id);
    madeEl.appendChild(cpdButton(MATS[id]));
  }
  madeCpd.hidden = madeShown.size === 0;
  madeCpd.querySelector('.count').textContent = '(' + madeShown.size + ')';
  rememberMade();
}
// forgetting: the buttons go, and so does the browser's memory of them (they come back if made again)
function forgetCompounds() {
  for (const id of madeShown) made.delete(id);
  madeShown.clear(); madeEl.textContent = '';
  showMade();
  setHint('Forgot the compounds you had made. Any still on the bench come back.');
}
// a group that folds: its header button opens and closes it
function foldable(g, open) {
  g.classList.toggle('open', open);
  const t = g.querySelector('.gtoggle');
  t.setAttribute('aria-expanded', open ? 'true' : 'false');
  t.addEventListener('click', () => { const o = !g.classList.contains('open'); g.classList.toggle('open', o); t.setAttribute('aria-expanded', o ? 'true' : 'false'); });
}
foldable(madeCpd, true); foldable(madeAlloys, true);
madeCpd.querySelector('.gclear').addEventListener('click', forgetCompounds);
madeAlloys.querySelector('.gclear').addEventListener('click', () => {
  alloysMade.clear(); alloyGroups.textContent = ''; keepAlloys(); countAlloys();
  setHint('Forgot the alloys you had made.');
});
// ---------- alloys you have made ----------
// Any solid alloy on the bench (cast, frozen, or a part) counts as made. Each kind (Steel, Bronze, "Nickel with
// 12% copper") gets one button in Made so far, with the make-up it had most recently; it paints and draws parts
// in that alloy. Kept by the browser and in save files, by material name.
const ALLOYS_KEY = 'powder-works-alloys';
const alloysMade = new Map();                    // kind name -> { h, s, x, wt, name }
const alloyKey = a => MATS[a.h].key + ':' + MATS[a.s].key;
function alloyColor(a) {
  const c = MATS[a.h].color, cs = MATS[a.s].color, k = Math.min(0.6, a.x * 2.5);
  return c.map((v, n) => Math.round(v + (cs[n] - v) * k));
}
function alloyEntry(h, s, x) {
  const wt = massOf(h, s, x);
  return { h, s, x, wt, name: alloyName(h, s, wt) };
}
// a part's material, with its alloy name if it is one
const partName = rb => rb.sx && rb.sol ? alloyName(rb.mat, rb.sol, massOf(rb.mat, rb.sol, rb.sx)) : MATS[rb.mat].name;
function alloyButton(a) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.alloy = alloyKey(a);
  b.setAttribute('aria-pressed', 'false');
  const sw = document.createElement('span');
  sw.className = 'sw'; sw.style.background = css(alloyColor(a));
  b.append(sw, a.name.includes('%') ? a.name : a.name + ' ' + pct(a.wt) + ' ' + MATS[a.s].sym);
  const show = () => showInfo(describeAlloy(a));
  b.addEventListener('pointerenter', show);
  b.addEventListener('focus', show);
  b.addEventListener('pointerleave', palDefault);
  b.addEventListener('click', () => { setMat(a.h, alloysMade.get(a.kind) || a); openPalette(false); });
  // the alloy button with a small button beside it to forget it
  const item = document.createElement('span');
  item.className = 'alloyItem';
  item.dataset.alloyKind = a.kind;
  const f = document.createElement('button');
  f.type = 'button'; f.className = 'forget'; f.textContent = '\u00d7';
  f.title = 'Forget this alloy'; f.setAttribute('aria-label', 'Forget ' + a.name + ' ' + pct(a.wt) + ' ' + MATS[a.s].name.toLowerCase());
  f.addEventListener('click', () => { alloysMade.delete(a.kind); item.remove(); keepAlloys(); countAlloys(); runSearch(); });
  item.append(b, f);
  item.alloy = a;
  return item;
}
function keepAlloys() {
  try { localStorage.setItem(ALLOYS_KEY, JSON.stringify([...alloysMade.values()].map(v => [MATS[v.h].key, MATS[v.s].key, v.x]))); } catch (e) {}
}
// alloys sit in one group per main metal ("Iron · 3 mixes"), folded when there are more than a few
function alloyGroup(h) {
  let g = alloyGroups.querySelector('[data-host="' + h + '"]');
  if (g) return g;
  g = document.createElement('div');
  g.className = 'mgroup sub'; g.dataset.host = h;
  g.innerHTML = '<div class="ghead"><button type="button" class="gtoggle"></button></div><div class="items compounds"></div>';
  foldable(g, true);
  // keep the groups in order of the metal's name
  const after = [...alloyGroups.children].find(o => MATS[+o.dataset.host].name > MATS[h].name);
  alloyGroups.insertBefore(g, after || null);
  return g;
}
function countAlloys() {
  for (const g of [...alloyGroups.children]) {
    const n = g.querySelectorAll('.alloyItem').length;
    if (!n) { g.remove(); continue; }
    const t = g.querySelector('.gtoggle');
    t.textContent = MATS[+g.dataset.host].name + ' · ' + n + (n === 1 ? ' mix' : ' mixes');
    if (!g.dataset.seen && n > 3) { g.classList.remove('open'); t.setAttribute('aria-expanded', 'false'); g.dataset.seen = '1'; }
  }
  madeAlloys.hidden = alloysMade.size === 0;
  madeAlloys.querySelector('.count').textContent = '(' + alloysMade.size + ')';
}
function addAlloy(a, quiet) {
  a.kind = a.name.startsWith(MATS[a.h].name + ' with') ? alloyKey(a) : a.name;
  const old = alloysMade.get(a.kind);
  if (old && Math.abs(old.x - a.x) < 0.1 * old.x) return false;
  alloysMade.set(a.kind, a);
  const btn = alloyGroups.querySelector('[data-alloy-kind="' + CSS.escape(a.kind) + '"]'), nb = alloyButton(a);
  if (btn) btn.replaceWith(nb); else alloyGroup(a.h).querySelector('.items').appendChild(nb);
  countAlloys();
  if (curAlloy && curAlloy.kind === a.kind) setMat(a.h, a);
  keepAlloys();
  if (!old && !quiet) setHint('New alloy: ' + a.name + ' (' + pct(a.wt) + ' ' + MATS[a.s].name.toLowerCase() + '). It is in Materials under Made so far.');
  return !old;
}
function learnAlloys(list, quiet) {
  let n = 0;
  for (const [hk, sk, x] of list || []) if (ID[hk] !== undefined && ID[sk] !== undefined && x > 0) n += addAlloy(alloyEntry(ID[hk], ID[sk], x), quiet) ? 1 : 0;
  return n;
}
// look over the bench for solid alloys
function scanAlloys(quiet) {
  const sums = new Map();
  for (let i = 0; i < N; i++) {
    if (!sx[i]) continue;
    const s = st[i];
    if (s !== STATIC && s !== POWDER && s !== PART) continue;
    const so = solute(i);
    if (!so) continue;
    const k = type[i] * 65536 + so, e = sums.get(k) || [0, 0];
    e[0] += sx[i]; e[1]++; sums.set(k, e);
  }
  let n = 0;
  for (const [k, [sum, cnt]] of sums) if (cnt >= 4) n += addAlloy(alloyEntry(Math.floor(k / 65536), k % 65536, sum / cnt), quiet) ? 1 : 0;
  return n;
}

function palButton(m, text) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.pal = m.id;
  b.style.setProperty('--c', css(m.color));
  b.setAttribute('aria-label', m.name);
  b.setAttribute('aria-pressed', 'false');
  if (text) b.textContent = text;
  const show = () => showInfo(describe(m));
  b.addEventListener('pointerenter', show);
  b.addEventListener('focus', show);
  b.addEventListener('pointerleave', palDefault);
  b.addEventListener('click', () => { setMat(m.id); openPalette(false); });
  return b;
}
(function buildPalette() {
  const table = document.getElementById('ptable');
  SYMS.forEach((sym, n) => {
    const z = n + 1, [row, col] = tablePos(z);
    const m = MATS[ID[sym]];
    let b;
    if (m && m.z === z) b = palButton(m, sym);
    else {
      b = document.createElement('button');
      b.type = 'button'; b.disabled = true; b.textContent = sym;
      b.setAttribute('aria-label', sym + ', not added yet');
    }
    b.style.gridRow = row; b.style.gridColumn = col;
    table.appendChild(b);
  });
  // every compound the elements can make, shown only when a search matches it
  const all = document.getElementById('allcpd');
  for (const m of MATS) if (m.gen) all.appendChild(cpdButton(m));
  const comp = document.getElementById('compounds');
  for (const key of ['water', 'sand', 'crude', 'gasoline', 'kerosene', 'diesel', 'lpg', 'tar', 'salt', 'rust', 'thermite', 'waste', 'neutron', 'wall']) {
    const m = MATS[ID[key]];
    const b = palButton(m, '');
    const sw = document.createElement('span');
    sw.className = 'sw'; sw.style.background = css(m.color);
    b.append(sw, m.name);
    comp.appendChild(b);
  }
})();

// Search by name, symbol or atomic number. Enter picks the best match.
const palSearch = document.getElementById('palSearch');
let palBest = null;
function runSearch() {
  const q = palSearch.value.trim().toLowerCase(), filtering = palFilters.size > 0;
  const tiles = palette.querySelectorAll('[data-pal]');
  palBest = null;
  let bestScore = 0, shown = 0;
  tiles.forEach(b => {
    const m = MATS[+b.dataset.pal];
    let score = q ? 0 : 1;
    if (filtering && !passes(traits(m))) score = -1;
    else if (q) {
      const name = m.name.toLowerCase(), sym = m.sym.toLowerCase();
      if (m.z && sym === q) score = 6;
      else if (m.z && String(m.z) === q) score = 5;
      else if (name === q) score = 5;
      else if (name.startsWith(q)) score = 4;
      else if (m.z && sym.startsWith(q)) score = 3;
      else if (name.includes(q)) score = 2;
      else if (!m.z && m.sym && m.sym.replace(/[₀-₉]/g, d => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d))).toLowerCase() === q) score = 6;
      else if (m.names && m.names.some(n => n.toLowerCase().includes(q))) score = 1;
    }
    b.classList.toggle('hit', score > 0);
    b.classList.remove('best');
    if (score > 0) shown++;
    if (q && score > bestScore) { bestScore = score; palBest = b; }
  });
  // alloys: by name, the metals in them, and the filters
  for (const item of alloyGroups.querySelectorAll('.alloyItem')) {
    const a = item.alloy, text = (a.name + ' ' + MATS[a.h].name + ' ' + MATS[a.s].name + ' ' + MATS[a.s].sym).toLowerCase();
    const hit = (!q || text.includes(q)) && (!filtering || passes(alloyTraits(a)));
    item.classList.toggle('hit', hit);
    if (hit) shown++;
  }
  // only groups with something to show, while searching or filtering
  const narrowing = q !== '' || filtering;
  for (const g of alloyGroups.children) g.hidden = narrowing && !g.querySelector('.alloyItem.hit');
  madeAlloys.hidden = alloysMade.size === 0 || (narrowing && !alloyGroups.querySelector('.alloyItem.hit'));
  madeCpd.hidden = madeShown.size === 0 || (narrowing && !madeEl.querySelector('.hit'));
  palette.classList.toggle('searching', q !== '');
  palette.classList.toggle('filtering', filtering);
  document.getElementById('palClear').hidden = !filtering;
  document.getElementById('palNone').hidden = !narrowing || shown > 0;
  if (palBest) { palBest.classList.add('best'); showInfo(describe(MATS[+palBest.dataset.pal])); }
  else if (q) showInfo('Nothing matches "' + palSearch.value.trim() + '" · try a name, a symbol like Fe, or an atomic number' + (filtering ? ', or turn off some filters' : ''));
  else palDefault();
}
document.querySelectorAll('#palFilters [data-f]').forEach(b => b.addEventListener('click', () => {
  const f = b.dataset.f, on = !palFilters.has(f);
  if (on) palFilters.add(f); else palFilters.delete(f);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  runSearch();
}));
document.getElementById('palClear').addEventListener('click', () => {
  palFilters.clear();
  document.querySelectorAll('#palFilters [data-f]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  runSearch();
});
palSearch.addEventListener('input', runSearch);
palSearch.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && palBest) { ev.preventDefault(); palBest.click(); }
  else if (ev.key === 'Escape') { ev.preventDefault(); openPalette(false); }
});

function openPalette(show) {
  palette.hidden = !show;
  matBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
  palSearch.value = '';
  runSearch();
  if (show) palSearch.focus(); else palSearch.blur();
}
matBtn.addEventListener('click', () => openPalette(palette.hidden));
document.getElementById('palClose').addEventListener('click', () => openPalette(false));

function setMat(id, alloy) {
  curMat = id;
  curAlloy = alloy && alloy.h === id ? alloy : null;
  const m = MATS[id];
  document.getElementById('matSw').style.background = css(curAlloy ? alloyColor(curAlloy) : m.color);
  document.getElementById('matName').textContent = curAlloy ? curAlloy.name : m.name;
  document.querySelectorAll('[data-alloy]').forEach(b => b.setAttribute('aria-pressed', curAlloy && b.dataset.alloy === alloyKey(curAlloy) ? 'true' : 'false'));
  const pc = css(MATS[partMat()].color);
  document.getElementById('partSw').style.background = pc;
  document.getElementById('blockSw').style.background = pc;
  document.querySelectorAll('[data-pal]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.pal === id ? 'true' : 'false'));
  if (tool !== 'part' && tool !== 'block') setTool('brush');
  else setTool(tool);
}
document.querySelectorAll('[data-mat]').forEach(b => b.addEventListener('click', () => setMat(ID[b.dataset.mat])));

// ---------- pointer ----------
function placeJoint(kind, fx, fy) {
  const s = snapAt(fx, fy);
  if (s.joint) {
    select({ rec: s.joint });
    setHint('Joint selected. Change it in the panel.');
    return;
  }
  const near = bodiesAt(Math.floor(s.x), Math.floor(s.y), 2);
  if (!near.length) { setHint('Nothing to join there. Click on a part, or where two parts touch.'); return; }
  const rec = makeJoint(kind, near[0], near[1] || null, planck.Vec2(s.x * S, s.y * S));
  select({ rec });
  setHint(kind === 'weld' ? (rec.B ? 'Welded two parts together.' : 'Welded the part to the background.') : rec.B ? 'Joined two parts.' : (s.center ? 'Pinned at the part’s centre.' : 'Pinned the part to the background.'));
}

function startMove(rb, fx, fy) {
  select({ rb });
  const p = rb.b.getPosition();
  drag = playing
    ? { mode: 'grab', j: grab(rb, fx, fy) }
    : { mode: 'move', rb, sx: fx, sy: fy, px: p.x, py: p.y, dx: 0, dy: 0 };
}

canvas.addEventListener('pointerdown', ev => {
  if (ev.button === 1 || ev.button === 2) {
    ev.preventDefault();
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    panning = { x: ev.clientX, y: ev.clientY, px: panX, py: panY };
    return;
  }
  if (ev.button === 0 && (tool !== 'select' || pasting)) pushUndo();
  ev.preventDefault();
  try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
  openPalette(false);
  const [fx, fy] = pointAt(ev);
  const x = Math.floor(fx), y = Math.floor(fy);
  if (pasting) { placePaste(fx, fy, ev.shiftKey); return; }
  down = true; lastX = x; lastY = y; dragX = x; dragY = y; hoverX = x; hoverY = y;
  erasePowerOnly = tool==='erase' && fan[y*W+x]>=CABLE;
  if (DEV_TOOLS[tool] > CABLE) {
    down = false;
    const i = y*W+x;
    let dir = fanDir;
    if (fan[i] === CABLE && !ev.shiftKey) {
      const vertical = fan[i-W] === CABLE && fan[i+W] === CABLE;
      const horizontal = fan[i-1] === CABLE && fan[i+1] === CABLE;
      if (vertical && !horizontal && dir <= 2) dir = 4;
      if (horizontal && !vertical && dir > 2) dir = 1;
    }
    paint(x,y,tool,0);
    ddir[i] = dir;
    return;
  }
  if (tool === 'magnet') {
    down = false;
    const rb = bodiesAt(x,y,0)[0];
    if (!rb) { setHint('Click a rigid part. Use Block to make one.'); return; }
    rb.magnet = rb.magnet === 1 ? -1 : rb.magnet === -1 ? 0 : 1;
    setHint(rb.magnet ? 'Red is north, blue is south. Click again to ' + (rb.magnet > 0 ? 'reverse the poles.' : 'remove the magnet.') : 'Magnet removed.');
    return;
  }
  if (tool === 'select') { selBox = { x0: snapCell(x), y0: snapCell(y), x1: snapCell(x), y1: snapCell(y) }; drag = { mode: 'select' }; return; }
  if (tool === 'block') { dragX = lastX = snapCell(x); dragY = lastY = snapCell(y); }
  if (tool === 'hinge' || tool === 'motor' || tool === 'weld') {
    placeJoint(tool, fx, fy);
    down = false;
  } else if (tool === 'gear' || tool === 'belt') {
    pickForLink(tool, fx, fy);
    down = false;
  } else if (tool === 'spring') {
    const s = snapAt(fx, fy);
    const near = bodiesAt(Math.floor(s.x), Math.floor(s.y), 2);
    if (!near.length) { setHint('Press on a part, then drag to where the spring\u2019s other end goes.'); down = false; return; }
    drag = { mode: 'spring', A: near[0], x: s.x, y: s.y, cx: fx, cy: fy };
  } else if (tool === 'slider') {
    const s = snapAt(fx, fy);
    if (s.joint) { select({ rec: s.joint }); down = false; return; }
    const near = bodiesAt(Math.floor(s.x), Math.floor(s.y), 2);
    if (!near.length) { setHint('Press on a part, then drag the way it should slide.'); down = false; return; }
    drag = { mode: 'slider', A: near[0], x: s.x, y: s.y, cx: fx, cy: fy };
  } else if (tool === 'move') {
    const power = powerAt(x,y);
    if (power<0 && fan[y*W+x]===CABLE && st[y*W+x]!==PART && !jointNear(fx,fy,1.6)) {
      down=false;
      select({dev:CABLE,cells:[y*W+x]});
      return;
    }
    if (power >= 0) {
      down = false;
      select({dev:fan[power], cells:[power]});
      if (fan[power] === BREAKER) setDevice(dset[power] ? 0 : 1);
      return;
    }
    const jn = jointNear(fx, fy, 1.6);
    // a device wins over a part that is merely next to it (the engine's injector sits beside its piston)
    const rb0 = bodiesAt(x, y, 0)[0];
    const devHere = !jn && (!rb0 || fan[y * W + x] === PICKUP || fan[y * W + x] === COIL) ? deviceAt(x, y) : null;
    const rb = devHere ? null : rb0 || bodiesAt(x, y, 1)[0];
    const ln = jn ? null : linkNear(fx, fy, 1.6);
    if (ln) { select({ link: ln }); down = false; return; }
    if (jn) {
      // a click selects the joint; dragging from it moves the part underneath instead
      select({ rec: jn });
      if (rb) drag = { mode: 'pending', rb, sx: fx, sy: fy }; else down = false;
      return;
    }
    if (!rb) {
      const dev = devHere || deviceAt(x, y);
      select(dev);
      if (dev && dev.dev === SWITCH) { setDevice(dset[dev.cells[0]] ? 0 : 1); setHint('Switch turned ' + (dset[dev.cells[0]] ? 'on.' : 'off.')); }
      down = false; return;
    }
    startMove(rb, fx, fy);
  } else if (BRUSHED[tool]) {
    const ctrl = ev.ctrlKey || ev.metaKey;
    altHeld = ev.altKey;
    if (ctrl && ev.shiftKey) { floodFill(x, y); down = false; }
    else if (ev.shiftKey) shape = { kind: 'line', x0: snapCell(x), y0: snapCell(y), x1: snapCell(x), y1: snapCell(y) };
    else if (ctrl) shape = { kind: 'rect', x0: snapCell(x), y0: snapCell(y), x1: snapCell(x), y1: snapCell(y) };
    else dab(x, y);
  }
});

canvas.addEventListener('pointermove', ev => {
  if (panning) { panX = panning.px + ev.clientX - panning.x; panY = panning.py + ev.clientY - panning.y; applyZoom(); return; }
  const [fx, fy] = pointAt(ev);
  const x = Math.floor(fx), y = Math.floor(fy);
  hoverX = x; hoverY = y; hoverFX = fx; hoverFY = fy;
  if (!down) return;
  if (drag && drag.mode === 'pending' && Math.hypot(fx - drag.sx, fy - drag.sy) > 1.5) startMove(drag.rb, drag.sx, drag.sy);
  if (drag && drag.mode === 'select') { selBox.x1 = snapCell(x); selBox.y1 = snapCell(y); }
  else if (drag && (drag.mode === 'slider' || drag.mode === 'spring')) { drag.cx = fx; drag.cy = fy; }
  else if (drag && drag.mode === 'grab') drag.j.setTarget(planck.Vec2(fx * S, fy * S));
  else if (drag && drag.mode === 'move') {
    const dx = snapCell(Math.round(fx - drag.sx)), dy = snapCell(Math.round(fy - drag.sy));
    if (dx !== drag.dx || dy !== drag.dy) {
      if (movePart(drag.rb, drag.px + dx * S, drag.py + dy * S, drag.rb.b.getAngle())) { drag.dx = dx; drag.dy = dy; }
    }
  } else if (shape) { shape.x1 = snapCell(x); shape.y1 = snapCell(y); altHeld = ev.altKey; }
  else if (BRUSHED[tool]) stroke(lastX, lastY, x, y);
  if (tool === 'block') { lastX = snapCell(x); lastY = snapCell(y); return; }
  lastX = x; lastY = y;
});

// Where the line or rectangle ends, snapped as Powder Toy does (GameView::lineSnapCoords and rectSnapCoords)
// while Alt is held: lines to horizontal, vertical or 45°, rectangles to squares.
function shapeEnd() {
  const { x0, y0, x1, y1 } = shape, dx = x1 - x0, dy = y1 - y0;
  if (!altHeld) return [x1, y1];
  altUsed = true;
  if (shape.kind === 'line') {
    if (Math.abs(dx) > 2 * Math.abs(dy)) return [x1, y0];
    if (Math.abs(dy) > 2 * Math.abs(dx)) return [x0, y1];
  }
  const d = Math.round(dx * dy > 0 ? (dx + dy) / 2 : (dx - dy) / 2);
  return dx * dy > 0 ? [x0 + d, y0 + d] : [x0 + d, y0 - d];
}
// The squares a line (stamped with the brush all along it) or a rectangle covers, each once
function shapeCells() {
  const [x1, y1] = shapeEnd(), out = new Set();
  const add = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) out.add(y * W + x); };
  if (shape.kind === 'rect') {
    for (let y = Math.min(shape.y0, y1); y <= Math.max(shape.y0, y1); y++)
      for (let x = Math.min(shape.x0, x1); x <= Math.max(shape.x0, x1); x++) add(x, y);
  } else {
    const r = DEV_TOOLS[tool] === CABLE ? 0 : brush - 1;
    for (const [cx, cy] of lineCells(shape.x0, shape.y0, x1, y1))
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 0.5) add(cx + dx, cy + dy);
  }
  return out;
}
// (device tools get no value: a new valve, heater or source starts at its usual setting, not at a material's number)
const toolMat = () => tool === 'core' ? ID.Fe : tool === 'part' ? partMat() : tool === 'fan' ? fanDir : DEV_TOOLS[tool] ? undefined : curMat;
function paintCells(cells) { const m = toolMat(), a = toolAlloy(); for (const i of cells) paint(i % W, (i / W) | 0, tool, 0, m, true, a); }
function applyShape() {
  if (DEV_TOOLS[tool]===CABLE && shape.kind==='line') {
    const [x,y] = shapeEnd();
    stroke(shape.x0,shape.y0,x,y);
  } else paintCells(shapeCells());
}
function floodFill(x, y) {
  const cells = floodRegion(x, y);
  if (!cells.length) { setHint('Fill works on empty space or loose material, not on a part.'); return; }
  paintCells(cells);
  if (tool === 'part') {
    const n = finishPart(toolAlloy());
    if (n) setHint((n === 1 ? 'Part made' : n + ' parts made') + passNote() + '. Join parts with Hinge.');
  } else setHint('Filled ' + cells.length + ' squares.');
}
// Holding Alt only snaps; stop a lone Alt press from sending the browser to its menu bar after drawing.
window.addEventListener('keydown', ev => { if (ev.key === 'Alt') { altHeld = true; if (shape) ev.preventDefault(); } });
window.addEventListener('keyup', ev => { if (ev.key === 'Alt') { altHeld = false; if (shape || altUsed) ev.preventDefault(); altUsed = false; } });

function release() {
  if (!down) return;
  down = false;
  if (shape) { applyShape(); shape = null; }
  if (drag && drag.mode === 'select') { finishSelect(); drag = null; return; }
  if (drag && drag.mode === 'spring') {
    const end = snapAt(drag.cx, drag.cy);
    if (Math.hypot(end.x - drag.x, end.y - drag.y) < 1.5) setHint('Drag further: a spring needs some length.');
    else {
      const other = bodiesAt(Math.floor(end.x), Math.floor(end.y), 1).find(rb => rb !== drag.A) || null;
      const rec = makeJoint('spring', drag.A, other, planck.Vec2(drag.x * S, drag.y * S), planck.Vec2(end.x * S, end.y * S));
      select({ rec });
      setHint(other ? 'Spring joins the two parts.' : 'Spring hangs the part from the background.');
    }
  } else if (drag && drag.mode === 'slider') {
    const rec = makeJoint('slider', drag.A, null, planck.Vec2(drag.x * S, drag.y * S), sliderAxis(drag));
    select({ rec });
    setHint('Slider added. The part can now only move along the dashed track.');
  } else if (drag && drag.mode === 'grab') ungrab(drag.j);
  else if (tool === 'block') {
    const rb = makePart(cellsRect(dragX, dragY, lastX, lastY), partMat(), toolAlloy());
    if (rb) select({ rb });
    setHint(rb ? partName(rb) + ' block placed' + passNote() + '. Pin it with Hinge, or let it fall.' : 'A block needs clear space. Drag it where no wall is in the way.');
  } else if (tool === 'part') {
    const n = finishPart(toolAlloy());
    if (n) setHint((n === 1 ? 'Part made' : n + ' parts made') + passNote() + '. Join parts with Hinge.');
  }
  drag = null;
}
canvas.addEventListener('pointerup', ev => { if (panning) { panning = null; return; } release(ev); });
canvas.addEventListener('contextmenu', ev => ev.preventDefault());   // Ctrl-click on a Mac is a right click
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => { hoverX = -1; snap = null; });
// ---------- zoom ----------
// Both bench canvases share one CSS transform; pointAt measures the canvas's box on screen, so drawing and
// picking follow it without change. The wheel zooms around the pointer (with Move and a part selected it still
// turns the part), + and - zoom about the middle, right- or middle-drag looks around.
const stageEl = document.getElementById('stage'), zoomBtn = document.getElementById('zoomBtn');
let zoom = 1, panX = 0, panY = 0, panning = null;
function applyZoom() {
  const w = stageEl.clientWidth, h = stageEl.clientHeight;
  panX = Math.min(0, Math.max(w - w * zoom, panX)); panY = Math.min(0, Math.max(h - h * zoom, panY));
  const t = zoom === 1 ? '' : 'translate(' + panX + 'px, ' + panY + 'px) scale(' + zoom + ')';
  canvas.style.transform = over.style.transform = t;
  zoomBtn.textContent = Math.round(zoom * 100) + '%';
  zoomBtn.setAttribute('aria-pressed', zoom === 1 ? 'false' : 'true');
}
function zoomAt(cx, cy, factor) {
  const nz = Math.max(1, Math.min(8, zoom * factor)), f = nz / zoom;
  panX = cx - (cx - panX) * f; panY = cy - (cy - panY) * f; zoom = nz;
  applyZoom();
}
const stagePoint = ev => { const r = stageEl.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
zoomBtn.addEventListener('click', () => { zoom = 1; panX = panY = 0; applyZoom(); });
window.addEventListener('resize', applyZoom);
canvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  if (tool === 'move' && sel && sel.rb) { turnSelected(ev.deltaY > 0 ? 1 : -1); return; }
  const [cx, cy] = stagePoint(ev);
  zoomAt(cx, cy, Math.exp(-ev.deltaY * 0.0015));
}, { passive: false });

// ---------- tools, play and rewind ----------
const passNote = () => passedLast ? ' (it passes through the ' + (passedLast === 1 ? 'part' : passedLast + ' parts') + ' it was drawn over)' : '';
function toolHint(name) {
  if (name === 'brush') return 'Painting ' + label(curMat, stateAt(MATS[curMat], AMBIENT)).toLowerCase() + '. Shift-drag: line (Alt snaps), Ctrl-drag: box, Ctrl+Shift-click: fill. T: all materials.';
  if (name === 'part' || name === 'block') {
    const made = MATS[partMat()].name.toLowerCase();
    const why = partMat() === curMat ? '' : ' (' + MATS[curMat].name + ' is not a solid block, so parts use iron)';
    return name === 'part'
      ? 'Draw a shape in ' + made + why + '. Each connected piece becomes a solid part when you let go. Draw over other parts and it passes through them, so a rod can cross a flywheel.'
      : 'Drag a rectangle to make a solid ' + made + ' part' + why + '. Over other parts, it passes through them.';
  }
  return TOOL_HINTS[name];
}
function setTool(name) {
  if (down) release();
  linkFirst = null;
  tool = name;
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === name ? 'true' : 'false'));
  const quick = name === 'brush';
  document.querySelectorAll('[data-mat]').forEach(b => b.setAttribute('aria-pressed', quick && ID[b.dataset.mat] === curMat ? 'true' : 'false'));
  const hint = toolHint(name);
  if (hint) setHint(hint);
}
document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
function setFanDir(d) {
  fanDir = d; G.paintDir = d;
  document.querySelectorAll('[data-dir]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.dir === d ? 'true' : 'false'));
}
document.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => { setFanDir(+b.dataset.dir); if (tool !== 'inverter' && tool !== 'pump' && tool !== 'coil' && tool !== 'pickup' && !(DEV_TOOLS[tool] > CABLE)) setTool('fan'); }));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
  view = +b.dataset.view;
  document.querySelectorAll('[data-view]').forEach(o => o.setAttribute('aria-pressed', o === b ? 'true' : 'false'));
  if (view === 5) setHint('Arrows show field direction. Brighter arrows mean a stronger field. Red marks north and blue marks south.');
  if (view === 4) setHint('Blue: fresh air · amber: burnt gas (or no air at all) · green: fuel not yet burned.');
}));

const playBtn = document.getElementById('play');
const rewindBtn = document.getElementById('rewind');
const modeEl = document.getElementById('mode');
let saved = null;
function setPlaying(p) {
  if (p && !playing) { saved = snapshot(); rewindBtn.disabled = false; }
  if (!p && drag && drag.mode === 'grab') { ungrab(drag.j); drag = null; }
  playing = p;
  playBtn.textContent = p ? 'Pause' : 'Play';
  modeEl.textContent = p ? 'Running' : 'Building';
  modeEl.dataset.mode = p ? 'run' : 'build';
}
playBtn.addEventListener('click', () => setPlaying(!playing));
// One frame at a time, and slow motion: time runs at `speed` frames per screen frame (2x runs two).
let speed = 1, speedAcc = 0;
const speedEl = document.getElementById('speed');
speedEl.addEventListener('change', () => { speed = +speedEl.value; speedAcc = 0; setHint(speed === 1 ? 'Normal speed.' : speed < 1 ? 'Slow motion: ' + speedEl.selectedOptions[0].textContent + ' speed.' : 'Double speed.'); });
function stepOnce() {
  if (playing) setPlaying(false);
  if (!saved) { saved = snapshot(); rewindBtn.disabled = false; }   // so Rewind goes back to before the first step
  step(); sampleGraph();
  if (sel && infoFor === sel) { updateInfo(); drawGraph(); }
}
document.getElementById('stepBtn').addEventListener('click', stepOnce);
function rewind() {
  if (!saved) return;
  if (drag && drag.mode === 'grab') ungrab(drag.j);
  drag = null; down = false;
  restore(saved);
  select(null);
  setPlaying(false);
  setHint('Rewound to how it was when you pressed Play.');
}
rewindBtn.addEventListener('click', rewind);

const meter = document.getElementById('stationMeter');
function updateStation() {
  const pickup = 110 * W + 156, pump = 132 * W + 220;
  meter.hidden = zoom !== 1 || preset !== 'station' || fan[pickup] !== WINDING || fan[pump] !== PUMP || tool !== 'move';
  if (meter.hidden) return;
  let water = 0;
  for (let y = 30; y < 59; y++) for (let x = 167; x < 218; x++) {
    const i = y * W + x;
    if (type[i] === ID.water && st[i] === LIQUID) water++;
  }
  document.getElementById('voltage').textContent = emf[pickup].toFixed(2) + ' V';
  const state = document.getElementById('pumpState');
  state.textContent = lit[pump] === 5 ? 'Powered' : 'Idle';
  state.classList.toggle('live', lit[pump] === 5);
  document.getElementById('tankWater').textContent = water + ' cells';
}
const presetEl = document.getElementById('preset');
function load(name) {
  if (undoReady) pushUndo();
  preset = name;
  drag = null; down = false;
  loadPreset(name);
  select(null);
  saved = null;
  rewindBtn.disabled = true;
  setPlaying(false);
  setTool(name === 'blank' ? 'brush' : name === 'reactor' || name === 'diesel' || name === 'hydraulic' || name === 'wind' || name === 'transformer' || name === 'overload' || name === 'alternator' || name === 'station' || name === 'engine' || name === 'chem' || name === 'refinery' || name === 'components' ? 'move' : 'fire');
  setHint(HINTS[name]);
}
presetEl.addEventListener('change', () => load(presetEl.value));
document.getElementById('reset').addEventListener('click', () => load(preset));
const brushEl = document.getElementById('brush');
brushEl.addEventListener('input', () => {
  brush = +brushEl.value;
  document.getElementById('brushval').textContent = brush;
});
const KEYS = { 'y': 'sensor', 'u': 'inverter', 'l': 'pump', 'z': 'electrode', 'g': 'spring', 'k': 'contact', 'w': 'wire', 'p': 'plug', 'i': 'injector', 'v': 'valve', 'o': 'switch', 'j': 'heater', 'f': 'fan', '5': 'fire', '6': 'part', '7': 'block', '8': 'hinge', '9': 'motor', '0': 'erase', 'm': 'move', 's': 'slider', 'b': 'brush', 'h': 'heat', 'c': 'cool' , 'x': 'weld' , 'a': 'select' , 'n': 'gear', 'd': 'belt' };
const MAT_KEYS = { '1': 'sand', '2': 'water', '3': 'gasoline', '4': 'wall' };
window.addEventListener('keydown', ev => {
  const tag = ev.target.tagName;
  if (tag === 'SELECT' || tag === 'INPUT' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const k = ev.key.toLowerCase();
  if (KEYS[k]) setTool(KEYS[k]);
  else if (MAT_KEYS[k]) { setMat(ID[MAT_KEYS[k]]); setTool('brush'); }
  else if ((DEV_TOOLS[tool] > CABLE || ['fan','coil','pickup','pump','inverter'].includes(tool)) && k.startsWith('arrow')) { ev.preventDefault(); setFanDir({ arrowright: 1, arrowleft: 2, arrowup: 3, arrowdown: 4 }[k]); }
  else if (k === 't') { ev.preventDefault(); openPalette(palette.hidden); }
  else if (k === ' ') { ev.preventDefault(); setPlaying(!playing); }
  else if (k === '.') stepOnce();
  else if (k === '+' || k === '=') zoomAt(stageEl.clientWidth / 2, stageEl.clientHeight / 2, 1.25);
  else if (k === '-' || k === '_') zoomAt(stageEl.clientWidth / 2, stageEl.clientHeight / 2, 0.8);
  else if (k === 'r') rewind();
  else if (k === 'q') turnSelected(-1);
  else if (k === 'e') turnSelected(1);
  else if (k === 'delete' || k === 'backspace') { if (sel) { ev.preventDefault(); pushUndo(); deleteSelection(); } }
  else if (k === 'escape') { if (!palette.hidden) openPalette(false); else if (linkFirst) { linkFirst = null; setHint(toolHint(tool)); } else select(null); }
});

// ---------- version ----------
// Filled in by the build (vite.config.js): package.json's version, the commit, and the build time.
const APP_VERSION = __APP_VERSION__;
const versionEl = document.getElementById('version');
versionEl.textContent = 'v' + APP_VERSION + ' \u00b7 ' + __COMMIT__;
versionEl.title = __COMMIT__ === 'dev' ? 'Running from the dev server' : 'Built ' + new Date(__BUILT__).toLocaleString();

let frameNo = 0;
function frame() {
  if (down && BRUSHED[tool] && tool !== 'part' && !shape) dab(lastX, lastY);
  let stepped = false;
  if (playing) { speedAcc += speed; while (speedAcc >= 1) { speedAcc -= 1; step(); stepped = true; if (speedAcc >= 1) sampleGraph(); } }
  if (sel && sel.group) { sel.group = sel.group.filter(rb => bodies.has(rb.id)); if (!sel.group.length) select(null); }
  if (sel && ((sel.rb && !bodies.has(sel.rb.id)) || (sel.rec && !jrecs.includes(sel.rec)) || (sel.link && !links.includes(sel.link)) || (sel.dev && fan[sel.cells[0]] !== sel.dev))) select(null);
  snap = hoverX >= 0 && (tool === 'hinge' || tool === 'motor' || tool === 'weld' || tool === 'slider' || tool === 'spring') ? snapAt(hoverFX, hoverFY) : null;
  render();
  if (sel && sel.rec && frameNo % 10 === 0) insSub.textContent = jointSub(sel.rec);
  if (sel && sel.dev === DRAIN && frameNo % 10 === 0) showDrainCount();
  if (playing && stepped) sampleGraph();
  if (sel && infoFor === sel && frameNo % 6 === 0) { updateInfo(); drawGraph(); }
  if (G.broke) {
    const b = G.broke, name = b.sx && b.sol ? alloyName(b.mat, b.sol, massOf(b.mat, b.sol, b.sx)) : MATS[b.mat].name;
    setHint(b.link ? (b.kind === 'gear' ? 'A gear stripped its teeth' : 'A belt slipped off') + ': the push passed what the ' + name.toLowerCase() + ' could take. Use a stronger metal, bigger wheels, or less load.'
      : b.kind === 'impact' ? 'A ' + name.toLowerCase() + ' part cracked on impact: it is brittle. A tough metal takes knocks.'
      : 'A ' + b.kind + ' gave way: the ' + name.toLowerCase() + ' around its pin ' + (b.brittle ? 'cracked' : 'tore') +
      ' once the load passed what it could take. Use a stronger metal, more part round the pin, or less load.');
    G.broke = null;
  }
  const news = G.madeNews;
  if (news !== null) {
    G.madeNews = null;
    if (MATS[news].gen) setHint('New compound: ' + MATS[news].name + ' (' + MATS[news].sym + '). It is in Materials under Made so far.');
    showMade();
  }
  if (frameNo % 60 === 0) scanAlloys();
  if (frameNo % 3 === 0) { updateStation(); updatePower(); }
  if (++frameNo % 6 === 0) {
    if (hoverX >= 0) {
      const i = hoverY * W + hoverX;
      const p = SOL[st[i]] ? '' : ' · ' + (P[i] + LP[i]).toFixed(2) + ' atm';
      const nearby = powerAt(hoverX,hoverY);
      const fd = fan[i];
      const over = nearby>=0 ? devName(nearby)+' · ' : fd >= CONTACT ? devName(i) + (lit[i] >= 4 ? ' (live)' : '') + ' \u00b7 ' : fd && !SOL[st[i]] ? 'Fan \u00b7 ' : '';
      const burnt = st[i] === NONE && ox[i] < 0.95 ? ' (' + Math.round(100 - ox[i] * 100) + '% burnt)' : '';
      const so = solute(i);
      let what = label(type[i], st[i]);
      if (so) {
        const wt = massShare(i), nm = alloyName(type[i], so, wt);
        what = (st[i] === LIQUID ? 'Molten ' + nm.toLowerCase() : nm) + ' (' + pct(wt) + ' ' + MATS[so].name.toLowerCase() + ')';
      }
      readoutEl.textContent = reactorText() + over + what + burnt + ' · ' + Math.round(temp[i]) + ' °C' + p;
    } else readoutEl.textContent = reactorText().replace(/ · $/, '') || ' ';
  }
  requestAnimationFrame(frame);
}
setMat(ID.sand);
load('transformer');
showMade();   // compounds discovered on earlier visits
try { learnAlloys(JSON.parse(localStorage.getItem(ALLOYS_KEY) || '[]'), true); } catch (e) {}
requestAnimationFrame(frame);

// ---------- undo / redo ----------
// Every edit first saves the whole bench, so it can be put back. Undo goes back past edits, not past time:
// while it plays, undo also puts the clock back to when the edit was made.
const undoStack = [], redoStack = [];
var undoReady = true;   // (scenes load before this point while the page starts; those are not edits)
// edits in the inspector: one undo step per touch, not one per slider movement
let lastInsPush = 0;
function pushUndoSoon() { const t = performance.now(); if (t - lastInsPush > 700) pushUndo(); lastInsPush = t; }
ins.addEventListener('pointerdown', ev => { if (ev.target.closest('button, input')) pushUndoSoon(); }, true);
ins.addEventListener('focusin', ev => { if (ev.target.tagName === 'INPUT') pushUndoSoon(); }, true);
const UNDO_MAX = 25;
const undoBtn = document.getElementById('undo'), redoBtn = document.getElementById('redo');
function refreshUndo() { undoBtn.disabled = !undoStack.length; redoBtn.disabled = !redoStack.length; }
function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > UNDO_MAX) undoStack.shift();
  redoStack.length = 0;
  refreshUndo();
}
function undo() {
  if (!undoStack.length) { setHint('Nothing to undo.'); return; }
  redoStack.push(snapshot());
  drag = null; down = false; select(null);
  restore(undoStack.pop());
  refreshUndo();
  setHint('Undone.');
}
function redo() {
  if (!redoStack.length) { setHint('Nothing to redo.'); return; }
  undoStack.push(snapshot());
  drag = null; down = false; select(null);
  restore(redoStack.pop());
  refreshUndo();
  setHint('Redone.');
}
undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
refreshUndo();

// ---------- save / open ----------
// A save is the whole bench as one compressed file. Materials are stored by name, so a save still opens
// after materials have been added or reordered in a later version.
const SAVE_VERSION = 1;
function encodeValue(v) {
  if (ArrayBuffer.isView(v)) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    let bin = '';
    for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
    return { $t: v.constructor.name, $d: btoa(bin) };
  }
  if (Array.isArray(v)) return v.map(encodeValue);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = encodeValue(v[k]); return o; }
  return v;
}
const ARRAY_TYPES = { Uint8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Int8Array, Uint8ClampedArray };
function decodeValue(v) {
  if (Array.isArray(v)) return v.map(decodeValue);
  if (v && typeof v === 'object') {
    if (v.$t) {
      const bin = atob(v.$d), bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      return new ARRAY_TYPES[v.$t](bytes.buffer);
    }
    const o = {}; for (const k in v) o[k] = decodeValue(v[k]); return o;
  }
  return v;
}
async function gzip(text, back) {
  const stream = (text instanceof Blob ? text : new Blob([text])).stream().pipeThrough(back ? new DecompressionStream('gzip') : new CompressionStream('gzip'));
  return back ? await new Response(stream).text() : await new Response(stream).blob();
}
// The file is a small JSON wrapper around the compressed bench, so it travels as an ordinary .json file.
async function saveBench() {
  try {
    const data = { app: 'powder-works', version: SAVE_VERSION, game: APP_VERSION, W, H, scene: preset, mats: MATS.map(m => m.key), made: [...made].filter(id => MATS[id].gen).map(id => MATS[id].key), alloys: [...alloysMade.values()].map(v => [MATS[v.h].key, MATS[v.s].key, v.x]), snap: encodeValue(snapshot()) };
    const packed = new Uint8Array(await (await gzip(JSON.stringify(data))).arrayBuffer());
    let bin = '';
    for (let k = 0; k < packed.length; k += 0x8000) bin += String.fromCharCode.apply(null, packed.subarray(k, k + 0x8000));
    const text = JSON.stringify({ app: 'powder-works', gz: btoa(bin) });
    const name = 'powder-works-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.json';
    // inside Claude the page cannot download by itself: it offers the file, and you confirm
    let dl = null;
    try { if (window.claude && window.claude.use) dl = await window.claude.use('downloads'); } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename: name, data: text }); setHint('Saved ' + name + '.'); }
      catch (e) { setHint(e && e.code === 'declined' ? 'Not saved.' : e && e.code === 'rate_limited' ? 'A save is already waiting for you to confirm.' : 'Could not save here (' + (e && e.code || 'unavailable') + ').'); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setHint('Saved ' + name + ' to your downloads.');
  } catch (err) {
    setHint('Could not save: ' + err.message);
  }
}
async function openBench(file) {
  try {
    let data = JSON.parse(await file.text());
    if (data && data.gz) {
      const bin = atob(data.gz), bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      data = JSON.parse(await gzip(new Blob([bytes]), true));
    }
    if (data.app !== 'powder-works' || !data.snap) throw new Error('that is not a Powder Works save');
    if (data.W !== W || data.H !== H) throw new Error('that save is for a different bench size');
    const snap = decodeValue(data.snap);
    // materials by name: map each saved id to today's id for the same material
    const map = new Uint16Array(Math.max(1, data.mats.length));
    data.mats.forEach((key, k) => { map[k] = ID[key] !== undefined ? ID[key] : 0; });
    for (let i = 0; i < snap.type.length; i++) {
      snap.type[i] = map[snap.type[i]] || 0;
      if (snap.st[i] === GAS && snap.aux[i] && snap.aux[i] !== NOTHING && snap.type[i] === FIRE) snap.aux[i] = map[snap.aux[i]] || NOTHING;
    }
    for (const b of snap.bodies) b.mat = map[b.mat] || ID.Fe;
    if (snap.sol) for (let i = 0; i < snap.sol.length; i++) { snap.sol[i] = map[snap.sol[i]] || 0; snap.sh[i] = map[snap.sh[i]] || 0; }
    if (snap.dmat) for (let i = 0; i < snap.dmat.length; i++) if (snap.dmat[i]) snap.dmat[i] = map[snap.dmat[i]] || 0;   // what each source makes
    pushUndo();
    drag = null; down = false; select(null);
    restore(snap);
    saved = null; rewindBtn.disabled = true; setPlaying(false);
    if (data.scene && HINTS[data.scene] !== undefined) { preset = data.scene; presetEl.value = data.scene; }
    const learnt = learnMade(data.made) + learnFromBench() + learnAlloys(data.alloys, true) + scanAlloys(true);
    showMade();
    setHint('Opened ' + file.name + '.' + (learnt ? ' ' + learnt + (learnt === 1 ? ' compound' : ' compounds') + ' from it added to Made so far.' : ''));
  } catch (err) {
    setHint('Could not open that file: ' + err.message);
  }
}
const fileIn = document.getElementById('fileIn');
document.getElementById('save').addEventListener('click', saveBench);
document.getElementById('open').addEventListener('click', () => fileIn.click());
fileIn.addEventListener('change', () => { if (fileIn.files[0]) openBench(fileIn.files[0]); fileIn.value = ''; });
// a save file dropped onto the bench opens too
canvas.addEventListener('dragover', ev => { ev.preventDefault(); });
canvas.addEventListener('drop', ev => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) openBench(f); });

const gridBtn = document.getElementById('grid'), gridSizeEl = document.getElementById('gridSize'), snapBtn = document.getElementById('snap');
function showGridState() {
  gridBtn.setAttribute('aria-pressed', gridOn ? 'true' : 'false');
  snapBtn.setAttribute('aria-pressed', snapOn ? 'true' : 'false');
  gridSizeEl.value = String(gridN);
}
showGridState();
gridBtn.addEventListener('click', () => { gridOn = !gridOn; showGridState(); keepGrid(); setHint(gridOn ? 'Grid on, every ' + gridN + ' cells.' + (snapOn ? '' : ' Turn on Snap to lock lines, boxes, joints and moves to it.') : 'Grid hidden.' + (snapOn ? ' Snap stays on.' : '')); });
gridSizeEl.addEventListener('change', () => { gridN = +gridSizeEl.value; keepGrid(); setHint('Grid every ' + gridN + ' cells.'); });
snapBtn.addEventListener('click', () => {
  snapOn = !snapOn;
  if (snapOn && !gridOn) gridOn = true;          // snapping to a grid you cannot see would be confusing
  showGridState(); keepGrid();
  setHint(snapOn ? 'Snap on: Shift lines, Ctrl boxes, Block corners, joints and moved parts lock to the grid. Freehand drawing stays free.' : 'Snap off.');
});

const edgesBtn = document.getElementById('edges');
edgesBtn.addEventListener('click', () => {
  const open = edgesBtn.getAttribute('aria-pressed') !== 'true';
  edgesBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
  edgesBtn.textContent = open ? 'Edges: open' : 'Edges: walled';
  G.openEdges = open;
  setHint(open ? 'Anything loose that reaches the edge of the bench leaves it.' : 'The edges of the bench hold everything in, like walls.');
});

window.addEventListener('keydown', ev => {
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
  const tag = ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT') return;
  const k = ev.key.toLowerCase();
  if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); redo(); }
  else if (k === 's') { ev.preventDefault(); saveBench(); }
  else if (k === 'o') { ev.preventDefault(); fileIn.click(); }
});

// ---------- select, copy, paste and stamps ----------
// Select drags a box; Ctrl+C / Ctrl+X take what is in it as a clip (see sim/clip.js); Ctrl+V shows the clip
// under the pointer to place with a click. R turns it a quarter, F mirrors it, Shift+F flips it upside down.
// Stamps are clips kept by the browser, with a small picture of each.
let selBox = null, clipboard = null, pasting = null;
const STAMPS_KEY = 'powder-works-stamps';
const DEV_RGB = { [SOURCE]: [79, 208, 138], [DRAIN]: [107, 79, 196], [CONTACT]: [214, 176, 64], [WIRE]: [176, 102, 58], [PLUG]: [225, 232, 240], [INJECTOR]: [168, 116, 222], [VALVE]: [92, 200, 120], [SWITCH]: [120, 230, 90],
  [HEATER]: [214, 92, 56], [SENSE_T]: [79, 209, 197], [SENSE_P]: [79, 209, 197], [SENSE_C]: [79, 209, 197], [INVERTER]: [199, 125, 255], [COIL]: [80, 219, 221], [PICKUP]: [255, 145, 77], [PUMP]: [58, 123, 213], [ELECTRODE]: [201, 209, 217] };
const boxOf = b => ({ x0: Math.min(b.x0, b.x1), y0: Math.min(b.y0, b.y1), x1: Math.max(b.x0, b.x1), y1: Math.max(b.y0, b.y1) });

// A clip drawn into a small canvas, one pixel a cell; ox, oy: where the clip's corner is in it
function clipCanvas(clip) {
  const pic = clipPicture(clip);
  let x0 = 0, y0 = 0, x1 = clip.w - 1, y1 = clip.h - 1;
  for (const [x, y] of pic) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d'), img = c.createImageData(w, h), d = img.data;
  for (const [x, y, m] of pic) {
    const col = m >= 0 ? MATS[m].color : m >= -4 ? [63, 167, 160] : DEV_RGB[-m] || [200, 200, 200];
    const o = ((y - y0) * w + (x - x0)) * 4;
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return { cv, ox: -x0, oy: -y0 };
}
function startPaste(clip) {
  if (!clip) { setHint('Nothing copied yet. Pick Select (A), drag a box, then Ctrl+C.'); return; }
  if (down) release();
  pasting = { clip: cloneClip(clip) };
  refreshPaste();
  setHint('Click to paste. R turns it, F mirrors it, Shift+F flips it upside down, Shift-click to paste more than once, Esc to stop.');
}
function refreshPaste() { const p = pasting; Object.assign(p, clipCanvas(p.clip)); p.joints = clipJoints(p.clip); }
// where the clip's top-left corner goes, for the pointer at fx, fy: the clip is centred on the pointer
function pasteCorner(fx, fy) { const c = pasting.clip; return [snapCell(Math.round(fx - c.w / 2)), snapCell(Math.round(fy - c.h / 2))]; }
function placePaste(fx, fy, again) {
  const [x0, y0] = pasteCorner(fx, fy);
  const made = pasteClip(pasting.clip, x0, y0);
  setHint('Pasted' + (made.length ? ' (' + made.length + (made.length === 1 ? ' part' : ' parts') + ')' : '') + (again ? '. Click to paste another.' : '. Ctrl+V pastes again.'));
  if (!again) pasting = null;
}
function finishSelect() {
  const b = boxOf(selBox);
  if (b.x1 - b.x0 < 1 && b.y1 - b.y0 < 1) { selBox = null; setHint(TOOL_HINTS.select); return; }
  selBox = b;
  // the parts with any cell in the box: their layers can be set together in the panel
  const group = [...bodies.values()].filter(rb => rb.foot.some(i => { const x = i % W, y = (i / W) | 0; return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }));
  select(group.length ? { group } : null);
  setHint('Selected ' + (b.x1 - b.x0 + 1) + ' × ' + (b.y1 - b.y0 + 1) + (group.length ? ', with ' + group.length + (group.length === 1 ? ' part' : ' parts') : '') + '. Ctrl+C copies, Ctrl+X cuts, Delete clears, and Stamps can keep it.');
}
function takeSelection(cut) {
  if (!selBox) { setTool('select'); setHint('Drag a box around what to ' + (cut ? 'cut' : 'copy') + ', then press Ctrl+' + (cut ? 'X' : 'C') + ' again.'); return null; }
  const { x0, y0, x1, y1 } = selBox;
  if (cut) pushUndo();
  const clip = cut ? cutRegion(x0, y0, x1, y1) : copyRegion(x0, y0, x1, y1);
  if (!clip) { setHint('There is nothing in the box to ' + (cut ? 'cut.' : 'copy.')); return null; }
  if (cut) { selBox = null; select(null); }
  clipboard = clip;
  const n = clip.parts.length;
  setHint((cut ? 'Cut' : 'Copied') + (n ? ' with ' + n + (n === 1 ? ' part' : ' parts') + (clip.joints.length ? ' and ' + clip.joints.length + (clip.joints.length === 1 ? ' joint' : ' joints') : '') : '') + '. Ctrl+V to paste.');
  return clip;
}
function drawClipOverlay() {
  if (selBox) {
    const b = boxOf(selBox);
    octx.setLineDash([5, 4]); octx.lineWidth = 1.5; octx.strokeStyle = '#e8edf3';
    octx.strokeRect(b.x0 * OS + 0.5, b.y0 * OS + 0.5, (b.x1 - b.x0 + 1) * OS - 1, (b.y1 - b.y0 + 1) * OS - 1);
    octx.setLineDash([]);
  }
  if (pasting && hoverX >= 0) {
    const [x0, y0] = pasteCorner(hoverFX, hoverFY), p = pasting;
    octx.save();
    octx.imageSmoothingEnabled = false; octx.globalAlpha = 0.6;
    octx.drawImage(p.cv, (x0 - p.ox) * OS, (y0 - p.oy) * OS, p.cv.width * OS, p.cv.height * OS);
    octx.restore();
    octx.setLineDash([5, 4]); octx.lineWidth = 1.5; octx.strokeStyle = SEL;
    octx.strokeRect(x0 * OS, y0 * OS, p.clip.w * OS, p.clip.h * OS);
    octx.setLineDash([]);
    for (const [jx, jy, kind] of p.joints) ring(x0 + jx, y0 + jy, 4, JCOL[kind] || SEL, 1.5);
  }
}

// ---------- stamps ----------
const stampsEl = document.getElementById('stamps'), stampsBtn = document.getElementById('stampsBtn');
const stampList = document.getElementById('stampList'), stampNone = document.getElementById('stampNone');
let stamps = [];
try { stamps = JSON.parse(localStorage.getItem(STAMPS_KEY) || '[]'); } catch (e) { stamps = []; }
function keepStamps() {
  try { localStorage.setItem(STAMPS_KEY, JSON.stringify(stamps)); return true; }
  catch (e) { setHint('The browser has no room left to keep that stamp. Delete some older stamps, or save the bench to a file.'); return false; }
}
function thumbOf(clip) {
  const { cv } = clipCanvas(clip), k = Math.max(1, Math.floor(Math.min(144 / cv.width, 90 / cv.height)));
  const t = document.createElement('canvas'); t.width = cv.width * k; t.height = cv.height * k;
  const c = t.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, t.width, t.height);
  return t.toDataURL();
}
function showStamps() {
  stampList.textContent = '';
  stampNone.hidden = stamps.length > 0;
  stamps.forEach((s, k) => {
    const row = document.createElement('div'); row.className = 'stamp';
    const use = document.createElement('button'); use.type = 'button'; use.className = 'use'; use.title = 'Paste this stamp';
    const img = document.createElement('img'); img.src = s.thumb; img.alt = ''; use.append(img);
    use.addEventListener('click', () => { openStamps(false); startPaste(s.clip); });
    const name = document.createElement('input'); name.type = 'text'; name.value = s.name; name.setAttribute('aria-label', 'Stamp name');
    name.addEventListener('change', () => { s.name = name.value.trim() || s.name; name.value = s.name; keepStamps(); });
    name.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') name.blur(); });
    const del = document.createElement('button'); del.type = 'button'; del.textContent = '×'; del.setAttribute('aria-label', 'Delete stamp ' + s.name);
    del.addEventListener('click', () => { stamps.splice(k, 1); keepStamps(); showStamps(); });
    row.append(use, name, del);
    stampList.append(row);
  });
}
function openStamps(show) {
  stampsEl.hidden = !show;
  stampsBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
  if (show) showStamps();
}
stampsBtn.addEventListener('click', () => openStamps(stampsEl.hidden));
document.getElementById('stampsClose').addEventListener('click', () => openStamps(false));
document.getElementById('stampPaste').addEventListener('click', () => { openStamps(false); startPaste(clipboard); });
document.getElementById('stampSave').addEventListener('click', () => {
  const clip = selBox ? copyRegion(selBox.x0, selBox.y0, selBox.x1, selBox.y1) : clipboard;
  if (!clip) { setHint('Select (A) a box around something first, or copy something.'); return; }
  let n = stamps.length + 1;
  while (stamps.some(s => s.name === 'Stamp ' + n)) n++;
  stamps.unshift({ name: 'Stamp ' + n, clip, thumb: thumbOf(clip) });
  if (!keepStamps()) { stamps.shift(); return; }
  showStamps();
  const box = stampList.querySelector('input');
  if (box) { box.focus(); box.select(); }
  setHint('Stamp saved. Type a name for it, or click its picture to paste it.');
});

window.addEventListener('keydown', ev => {
  const tag = ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const k = ev.key.toLowerCase();
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
    if (k === 'c') takeSelection(false);
    else if (k === 'x') takeSelection(true);
    else if (k === 'v') startPaste(clipboard);
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    return;
  }
  if (pasting && !ev.altKey) {
    if (k === 'r') { turnClip(pasting.clip); refreshPaste(); }
    else if (k === 'f') { (ev.shiftKey ? mirrorClipV : mirrorClip)(pasting.clip); refreshPaste(); }
    else if (k === 'escape') { pasting = null; setHint('Paste put away. Ctrl+V brings it back.'); }
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  } else if (selBox && (!sel || sel.group) && (k === 'delete' || k === 'backspace')) {
    ev.preventDefault(); ev.stopImmediatePropagation();
    pushUndo(); cutRegion(selBox.x0, selBox.y0, selBox.x1, selBox.y1); selBox = null; select(null);
    setHint('Cleared.');
  } else if (selBox && k === 'escape' && stampsEl.hidden && palette.hidden) { selBox = null; }
}, true);

// ---------- collision layers ----------
const insLayers = document.getElementById('insLayers'), layersBtn = document.getElementById('layersBtn');
const LAYER_COL = ['#e06c75', '#61afef', '#98c379', '#e5c07b', '#c678dd'];
let showLayersOn = false;
const layerParts = () => sel ? (sel.group || (sel.rb ? [sel.rb] : [])) : [];
function showLayers() {
  const parts = layerParts();
  insLayers.querySelectorAll('[data-layer]').forEach(b => {
    const bit = 1 << +b.dataset.layer, on = parts.filter(rb => rb.layers & bit).length;
    b.setAttribute('aria-pressed', on === parts.length ? 'true' : on ? 'mixed' : 'false');
  });
}
insLayers.querySelectorAll('[data-layer]').forEach(b => b.addEventListener('click', () => {
  const parts = layerParts();
  if (!parts.length) return;
  const bit = 1 << +b.dataset.layer, all = parts.every(rb => rb.layers & bit);
  // on for all, unless all already have it; a part is never left on no layer at all
  if (all && parts.some(rb => rb.layers === bit)) { setHint('A part has to be on at least one layer.'); return; }
  pushUndo();
  for (const rb of parts) setLayers(rb, all ? rb.layers & ~bit : rb.layers | bit);
  showLayers();
  if (!showLayersOn) toggleLayerView(true);
  setHint((parts.length === 1 ? 'The part is' : 'The parts are') + ' ' + (all ? 'off' : 'on') + ' layer ' + LAYERS[+b.dataset.layer] + '. Parts hit each other only if they share a layer.');
}));
function toggleLayerView(on) {
  showLayersOn = on;
  layersBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
}
layersBtn.addEventListener('click', () => toggleLayerView(!showLayersOn));
// the layer view: each part tinted with its first layer's colour and labelled with its layers
function drawLayerView() {
  if (!showLayersOn) return;
  octx.save();
  for (const rb of bodies.values()) {
    let first = 0;
    while (first < 4 && !(rb.layers & (1 << first))) first++;
    octx.fillStyle = LAYER_COL[first]; octx.globalAlpha = 0.45;
    for (const i of rb.foot) if (bid[i] === rb.id) octx.fillRect((i % W) * OS, ((i / W) | 0) * OS, OS, OS);
    const c = rb.b.getWorldCenter(), label = [...LAYERS].filter((_, k) => rb.layers & (1 << k)).join('');
    octx.globalAlpha = 1;
    octx.font = 'bold 12px ui-monospace, monospace'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
    octx.lineWidth = 3; octx.strokeStyle = '#0b0f14'; octx.strokeText(label, c.x / S * OS, c.y / S * OS);
    octx.fillStyle = '#f4f6f8'; octx.fillText(label, c.x / S * OS, c.y / S * OS);
  }
  octx.restore();
}
