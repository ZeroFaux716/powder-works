// The simulation's public face: everything re-exported, and the Sim object the tests use.
import { GAS, H, LIQUID, NONE, P0, PART, POWDER, S, STATIC, W } from './constants.js';
import { ID, MATS } from './materials.js';
import { NE0, PAIR_PRODUCT } from './chemdata.js';
import { CAPS, CPDI, stateAt } from './tables.js';
import { G, LP, aux, pairKey, passPairs, bid, bodies, ddir, dset, fan, gate, lat, life, lit, ox, st, type, world } from './grid.js';
import { burn, made, need } from './reactions.js';
import { spark } from './electrics.js';
import { emit, nFast, nX, nY } from './neutrons.js';
import { FX, FY, P, temp } from './flow.js';
import { bodiesAt, letPass, partCovers, removeBody, setLayers, LAYERS, ALL_LAYERS } from './parts.js';
import { grab, jointNear, jointPoint, jrecs, links, longAxis, makeJoint, makeLink, movePart, removeJoint, removeLink, setJointKind, setLinkRatio, setMotor, setSpring, snapPoint, springEnds, ungrab } from './joints.js';
import { clearAll, restore, snapshot, step } from './world.js';
import { addBody, cellsDisc, cellsRect, draft, fill, finishPart, floodRegion, lineCells, makePart, paint } from './editing.js';
import { loadPreset } from './scenes.js';
import { asleepCount, setSleeping } from './sleep.js';
import { solute, massShare, meltOf, meltWith, alloyName } from './alloys.js';
import { partInfo, jointInfo, linkInfo, MASS_SCALE } from './info.js';
import { setSource, devicesChanged, runSources } from './sources.js';
import { copyRegion, cutRegion, pasteClip, turnClip, mirrorClip, mirrorClipV, cloneClip, clipPicture } from './clip.js';

export * from './constants.js';
export * from './materials.js';
export * from './chemdata.js';
export * from './tables.js';
export * from './grid.js';
export * from './reactions.js';
export * from './electrics.js';
export * from './neutrons.js';
export * from './cells.js';
export * from './flow.js';
export * from './parts.js';
export * from './joints.js';
export { amps, volts, losses, charge, mutualV } from './power.js';
export { emf } from './magnetism.js';
export * from './world.js';
export * from './editing.js';
export * from './scenes.js';
export * from './sleep.js';
export * from './alloys.js';
export * from './strength.js';
export * from './info.js';
export * from './clip.js';
export * from './sources.js';

export const Sim = {
  W, H, P0, S, MATS, ID, NONE, STATIC, POWDER, LIQUID, GAS, PART, type, st, life, bid, bodies,
  setOpenEdges(v) { G.openEdges = v; }, fan, lit, dset, gate, ddir, setPaintDir(d) { G.paintDir = d; }, need, made, CPDI, NE0, PAIR_PRODUCT, takeNews() { const m = G.madeNews; G.madeNews = null; return m; }, burn, spark, get FX() { return FX; }, get FY() { return FY; }, nX, nY, nFast, emit, get neutrons() { return G.nCount; }, get temp() { return temp; }, get P() { return P; }, get world() { return world; },
  lat, aux, ox, LP, CAPS, jrecs, springEnds, setSpring, step, paint, finishPart, addBody, cellsRect, cellsDisc, removeBody, loadPreset, clearAll, fill, stateAt,
  bodiesAt, makeJoint, removeJoint, links, makeLink, removeLink, setLinkRatio, setJointKind, setMotor, jointPoint, jointNear, snapPoint, longAxis,
  setSleeping, asleepCount, solute, massShare, meltOf, meltWith, alloyName, partInfo, jointInfo, linkInfo, MASS_SCALE, movePart, grab, ungrab, snapshot, restore, makePart, passPairs, pairKey, letPass, partCovers, draft, lineCells, floodRegion,
  setSource, devicesChanged, runSources, setLayers, LAYERS, ALL_LAYERS,
  copyRegion, cutRegion, pasteClip, turnClip, mirrorClip, mirrorClipV, cloneClip, clipPicture
};
