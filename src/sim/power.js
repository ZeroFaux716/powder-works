import { AMBIENT, DT, GAS, LIQUID, N, NONE, STATIC, W } from './constants.js';
import { AC, BATTERY, BREAKER, CABLE, CAPACITOR, DIR_STEP, INDUCTOR, POWER_PUMP,
  WINDING, arc, clearCell, dcount, ddir, dset, excess, fan, lit, st, type } from './grid.js';
import { emf, sampleCoil, windingForce } from './magnetism.js';
import { ID, MATS } from './materials.js';
import { temp, P } from './flow.js';

export const volts = new Float64Array(N), amps = new Float64Array(N);
export const losses = new Float64Array(N), mutualV = new Float64Array(N);
export const branches = [], cables = [];
export const capacity = 120; // coulombs per battery
export const charge = i => Math.max(0,1-dcount[i]/capacity);
export const wireR = i => dset[i]===1 ? 0.005 : 0.001;
export function resetPower() {
  for (const a of [volts,amps,losses,mutualV]) a.fill(0);
  branches.length = cables.length = 0;
}
const valid = (i,j) => j>=0 && j<N && Math.abs(i%W-j%W)<=1;
const iron = i => st[i]===STATIC && type[i]===ID.Fe;
const offsets = [-1,1,-W,W];

// Core labels follow the actual solid iron, so cutting or melting it opens the flux path.
function coreAt(i, labels) {
  if (!iron(i)) return -1;
  if (labels.has(i)) return labels.get(i);
  const todo=[i];
  labels.set(i,i);
  for (const p of todo) for (const d of offsets) {
    const j=p+d;
    if (valid(p,j) && iron(j) && !labels.has(j)) { labels.set(j,i); todo.push(j); }
  }
  return i;
}

// L = leakage + shared flux. A core contributes an outer product of signed
// turns. Air coupling is the overlap of two 16-cell square flux footprints.
// Both terms are positive semidefinite, including with reversed windings.
function linkCoils(edges) {
  const coils=[], labels=new Map(), cores=new Map(), pairs=[];
  for (const e of edges) if (e.coil) {
    const i=e.i, dir=ddir[i]||1, axis=dir>2;
    const sign=dir===2 || dir===3 ? -1 : 1;
    const scale=sign*Math.sqrt(e.L);
    const core=coreAt(i,labels);
    if (core>=0) {
      if (!cores.has(core)) cores.set(core,[]);
      const turns=sign*(fan[i]===WINDING ? dset[i]/10 : Math.sqrt(e.L/0.1));
      cores.get(core).push({e,turns});
      e.coreZ=6*turns*turns/DT;
      e.diag+=e.coreZ;
    }
    for (const c of coils) if (axis===c.axis) {
      const dx=Math.abs(i%W-c.i%W), dy=Math.abs(Math.floor(i/W)-Math.floor(c.i/W));
      if (dx<16 && dy<16) pairs.push([e,c.e,0.85*scale*c.scale*(1-dx/16)*(1-dy/16)/DT]);
    }
    coils.push({i,axis,e,scale});
  }
  return () => {
    for (const [a,b,k] of pairs) { a.drop+=k*b.flow; b.drop+=k*a.flow; }
    for (const group of cores.values()) {
      let flux=0;
      for (const {e,turns} of group) flux+=turns*e.flow;
      for (const {e,turns} of group) e.drop+=6*turns*flux/DT;
    }
  };
}

function device(i,a,b) {
  const kind=fan[i], value=dset[i];
  let r=value, source=0, L=0;
  if (kind===BATTERY) { r=0.5; source=value; }
  if (kind===AC) {
    dcount[i]=(dcount[i]+DT*0.5)%1;
    r=0.5; source=value*Math.sin(2*Math.PI*dcount[i]);
  }
  if (kind===BREAKER) r=0.01;
  if (kind===CAPACITOR) { r=DT*1000/Math.max(1,value); source=-dcount[i]; }
  if (kind===WINDING || kind===INDUCTOR) {
    const turns=value/10;
    L=kind===WINDING ? 0.1*turns*turns+0.01 : Math.max(1,value)/1000;
    r=kind===WINDING ? 1+turns : 0.1;
    if (kind===WINDING) { sampleCoil(i); source=emf[i]; }
    source+=dcount[i]*L/DT;
  }
  return {i,a,b,r:Math.max(0.001,r),L,source,coil:L>0};
}

// Form a spanning forest. Each extra edge closes one independent loop.
// The tree routes the return currents exactly, even through branched cables.
function forest(edges,n) {
  const parent=Int32Array.from({length:n},(_,i)=>i);
  const root=i=>{ while(parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i]; } return i; };
  const adj=Array.from({length:n},()=>[]), chords=[], order=[];
  for (const e of edges) {
    const a=root(e.a), b=root(e.b);
    if (a===b) chords.push(e);
    else { parent[a]=b; adj[e.a].push(e); adj[e.b].push(e); }
  }
  const visited=new Uint8Array(n);
  for (let j=0;j<n;j++) if (!visited[j]) {
    const todo=[j]; visited[j]=1;
    for (const p of todo) for (const e of adj[p]) {
      const child=p===e.a ? e.b : e.a;
      if (visited[child]) continue;
      visited[child]=1; todo.push(child);
      order.push({e,p,child,sign:p===e.a ? 1 : -1});
    }
  }
  return {root,order,chords};
}

// Backward Euler and Kirchhoff voltage balance in loop space. The matrix
// product routes currents up the tree, then integrates drops down it.
// No dense wire-by-wire matrix, and floating secondaries need no ground.
function solve(edges,n) {
  const {root,order,chords}=forest(edges,n);
  const v=new Float64Array(n), size=chords.length;
  const x=new Float64Array(size), p=new Float64Array(size), res=new Float64Array(size);
  for (const e of edges) {
    e.diag=e.z=e.r+(e.L||0)/DT;
    e.flow=e.coil ? dcount[e.i] : 0;
    e.drop=0;
  }
  const link=linkCoils(edges);
  link();
  for (const e of edges) e.rhs=e.source+e.drop;
  function route(vector,withSources) {
    v.fill(0);
    for (let k=0;k<size;k++) {
      const e=chords[k]; e.flow=vector[k];
      v[e.a]+=e.flow; v[e.b]-=e.flow;
    }
    for (let k=order.length-1;k>=0;k--) {
      const {e,child,p,sign}=order[k];
      e.flow=sign*v[child]; v[p]+=v[child];
    }
    for (const e of edges) e.drop=e.flow*e.z-(withSources ? e.rhs : 0);
    link();
    v.fill(0);
    for (const {e,child,p,sign} of order) v[child]=v[p]-sign*e.drop;
    for (const e of chords) e.error=e.drop-v[e.a]+v[e.b];
  }
  route(x,true);
  for (let k=0;k<size;k++) res[k]=-chords[k].error;
  let previous=0;
  for (let step=0;step<Math.min(2*size+2,512);step++) {
    let norm=0;
    for (let k=0;k<size;k++) norm+=res[k]**2/chords[k].diag;
    if (norm<1e-18) break;
    for (let k=0;k<size;k++) p[k]=res[k]/chords[k].diag+(previous ? norm/previous : 0)*p[k];
    route(p,false);
    let denom=0;
    for (let k=0;k<size;k++) denom+=chords[k].error*p[k];
    if (denom<=0) break;
    const alpha=norm/denom;
    for (let k=0;k<size;k++) { x[k]+=alpha*p[k]; res[k]-=alpha*chords[k].error; }
    previous=norm;
  }
  route(x,true);
  return {v,root};
}

// Each electrical overlay has its own thermal mass. Exchange heat with
// whatever material is actually passing under it, including cooling liquid.
function warm(i) {
  const cable=fan[i]===CABLE;
  const capacityK=cable ? (dset[i]===1 ? 0.0004 : 0.001) : 0.35;
  const transfer=(AMBIENT+excess[i]-temp[i])*(st[i]===LIQUID ? 1.8 : 0.19)*DT;
  excess[i]=Math.min(4000,excess[i]+losses[i]*DT/capacityK-transfer);
  const cp=st[i]===NONE || st[i]===GAS ? 0.15 : MATS[type[i]].cap;
  temp[i]=Math.min(4500,Math.max(-270,temp[i]+transfer*capacityK/Math.max(0.05,cp)));
}
function melt(i) {
  fan[i]=ddir[i]=dset[i]=lit[i]=0;
  excess[i]=dcount[i]=amps[i]=losses[i]=0;
  // Never overwrite an existing solid, particle or moving machine.
  for (const j of [i,i+W,i-1,i+1,i-W]) if (valid(i,j) && st[j]===NONE && !fan[j]) {
    clearCell(j);
    type[j]=ID.Cu; st[j]=LIQUID; temp[j]=MATS[ID.Cu].melt+120; P[j]=0;
    break;
  }
}

const nodes=new Int32Array(N);
export function solvePower(ignite) {
  if (!branches.length) {
    for (const i of cables) {
      losses[i]=amps[i]=volts[i]=0;
      warm(i);
      if (AMBIENT+excess[i]>=MATS[ID.Cu].melt) melt(i);
    }
    return;
  }
  nodes.fill(-1);
  let n=0;
  const edges=[], gaps=[];
  for (const i of cables) {
    nodes[i]=n++;
    losses[i]=amps[i]=0;
  }
  for (const i of cables) for (const d of [1,W]) {
    const j=i+d;
    if (!valid(i,j)) continue;
    if (fan[j]===CABLE) {
      edges.push({a:nodes[i],b:nodes[j],i,j,r:(wireR(i)+wireR(j))/2,source:0});
    } else if (!fan[j] && valid(j,j+d) && fan[j+d]===CABLE && (st[j]===NONE || st[j]===GAS)) {
      gaps.push({i:j,a:nodes[i],b:nodes[j+d]});
    }
  }
  for (const i of branches) {
    const d=DIR_STEP[ddir[i]||1];
    const pin=j=>valid(i,j) && nodes[j]>=0 ? nodes[j] : n++;
    const a=pin(i-d),b=pin(i+d);
    amps[i]=volts[i]=losses[i]=mutualV[i]=0;
    if (fan[i]===BREAKER && !dset[i]) gaps.push({i,a,b});
    else if (fan[i]!==BATTERY || charge(i)>0) edges.push(device(i,a,b));
  }
  // Test breakdown against the open-gap solution. Only bridge points
  // with a real return path. Re-solve before committing any stored energy.
  let {v,root}=solve(edges,n);
  let conducting=false;
  for (const {i,a,b} of gaps) if (root(a)===root(b)) {
    const drop=v[a]-v[b];
    if (fan[i]===BREAKER) volts[i]=drop;
    if (Math.abs(drop)>=(arc[i] ? 8 : 32)) {
      edges.push({i,a,b,r:5,source:0,discharge:true});
      conducting=true;
    }
  }
  if (conducting) ({v,root}=solve(edges,n));
  for (const e of edges) {
    const {i,j,a,b,flow}=e;
    if (j!==undefined) {
      for (const k of [i,j]) {
        amps[k]=Math.max(amps[k],Math.abs(flow));
        losses[k]+=0.5*wireR(k)*flow*flow;
      }
      continue;
    }
    const kind=fan[i];
    amps[i]=flow===0 ? 0 : flow; volts[i]=v[a]-v[b];
    if (e.discharge) {
      losses[i]=flow*flow*e.r;
      if (Math.abs(flow)>0.1) {
        arc[i]=7;
        if (ignite) ignite(i);
      }
      continue;
    }
    if (kind===BATTERY) dcount[i]=Math.min(capacity,dcount[i]+Math.max(0,flow)*DT);
    if (kind===CAPACITOR) dcount[i]=volts[i];
    else if (kind!==POWER_PUMP) losses[i]=flow*flow*e.r;
    if (e.coil) {
      mutualV[i]=e.z*flow-e.source-e.drop+(e.coreZ||0)*(flow-dcount[i]);
      dcount[i]=flow;
      if (kind===WINDING) windingForce(i,flow);
    }
    lit[i]=Math.abs(flow)>1e-6 ? 5 : 0;
  }
  for (const i of branches) warm(i);
  // A series run reaches failure almost simultaneously. Open its hottest
  // point first and re-evaluate currents before breaking the next link.
  const hottest=new Map();
  for (const i of cables) {
    volts[i]=v[nodes[i]];
    warm(i);
    if (AMBIENT+excess[i]>=MATS[ID.Cu].melt && (losses[i]>0 || temp[i]>=MATS[ID.Cu].melt)) {
      const key=root(nodes[i]);
      if (!hottest.has(key) || excess[i]>excess[hottest.get(key)]) hottest.set(key,i);
    }
  }
  for (const i of hottest.values()) melt(i);
}
