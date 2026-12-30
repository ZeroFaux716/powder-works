import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, W, run, count, ID } from './helpers.js';
import { amps, volts, mutualV, losses, charge, capacity } from '../../src/sim/power.js';
import { arc, CABLE, dcount, excess } from '../../src/sim/grid.js';
import { electric } from '../../src/sim/electrics.js';

const at=(x,y)=>y*W+x;
const frames=n=>{ for(let k=0;k<n;k++) electric(); };
const primary=at(92,83), secondary=at(148,83), load=at(215,83);
const left=at(24,83), right=at(140,83), link=at(62,124), gap=at(178,124);

test('iron couples isolated windings, reflects load to the supply and respects energy balance',()=>{
  function measure(connected,turns) {
    Sim.loadPreset('transformer');
    Sim.dset[secondary]=turns;
    Sim.dset[at(182,42)]=Number(connected);
    frames(360);
    let input=0, output=0, peak=0, rms=0;
    for (let k=0;k<120;k++) {
      electric();
      input+=volts[primary]*amps[primary];
      output+=volts[load]*amps[load];
      peak=Math.max(peak,Math.abs(volts[secondary]));
      rms+=amps[primary]**2;
    }
    return {input:input/120, output:output/120, peak, rms:Math.sqrt(rms/120)};
  }
  const open=measure(false,20), stepDown=measure(false,5), loaded=measure(true,20);
  assert.ok(open.peak>3.9*stepDown.peak && open.peak<4.1*stepDown.peak);
  assert.equal(open.output,0);
  assert.ok(loaded.rms>open.rms);
  assert.ok(loaded.output>1 && loaded.input>loaded.output);
  Sim.fill(115,50,125,120,null);
  electric();
  assert.ok(Math.abs(mutualV[secondary])<1e-8);
  frames(420); // stored magnetic energy still has to decay
  assert.ok(Math.abs(amps[load])<1e-7);
});

test('air coupling depends on spacing and stops at steady DC',()=>{
  Sim.loadPreset('blank');
  Sim.setPaintDir(1);
  for (let x=50;x<=70;x++) for (const y of [60,72]) Sim.paint(x,y,'cable',0);
  for (let y=61;y<72;y++) for (const x of [50,70]) Sim.paint(x,y,'cable',0);
  Sim.paint(60,60,'winding',0);
  Sim.paint(60,72,'battery',0,3);
  Sim.paint(60,56,'winding',0);
  Sim.paint(60,22,'winding',0);
  electric();
  assert.ok(Math.abs(mutualV[at(60,56)])>0.5);
  assert.equal(mutualV[at(60,22)],0);
  frames(120);
  assert.ok(Math.abs(mutualV[at(60,56)])<1e-4);
});

test('battery charge follows delivered current, survives rewind and runs out',()=>{
  Sim.loadPreset('overload');
  Sim.dset[at(62,42)]=0;
  frames(10);
  assert.equal(charge(left),1);
  Sim.dset[at(62,42)]=1;
  electric();
  assert.ok(Math.abs(dcount[left]-amps[left]/60)<1e-6);
  const snap=Sim.snapshot();
  dcount[left]=capacity-0.01;
  frames(2);
  assert.equal(charge(left),0);
  assert.equal(amps[left],0);
  Sim.restore(snap);
  assert.equal(dcount[left],snap.dcount[left]);
  assert.equal(excess[link],snap.excess[link]);
});

test('thin cable heats by I squared R, melts into copper and opens the circuit',()=>{
  Sim.loadPreset('overload');
  run(50);
  assert.ok(Math.abs(losses[link]-amps[left]**2*0.005)<1e-8);
  assert.ok(excess[link]>10*excess[link-1]);
  assert.ok(Sim.temp[at(100,83)]>20);
  for (let k=0;k<150 && Sim.fan[link]===CABLE;k++) run(1);
  assert.equal(Sim.fan[link],0);
  assert.equal(count('Cu',{state:Sim.LIQUID}),1);
  run(1);
  assert.equal(amps[left],0);
  assert.equal(Sim.fan[link-1],CABLE);
});

test('an air arc conducts, ignites gas and extinguishes when its return breaks',()=>{
  Sim.loadPreset('overload');
  Sim.dset[right]=12;
  electric();
  assert.equal(amps[right],0);
  Sim.dset[right]=36;
  electric();
  assert.ok(arc[gap] && amps[right]>1);
  assert.equal(Sim.type[gap],ID.fire);
  Sim.dset[at(178,42)]=0;
  frames(10);
  assert.equal(amps[right],0);
  assert.equal(arc[gap],0);
});

test('a normal cable also fails on a sustained short',()=>{
  Sim.loadPreset('overload');
  Sim.paint(62,124,'cable',0);
  Sim.dset[left]=18;
  Sim.paint(100,83,'erase',0);
  Sim.paint(100,83,'cable',0);
  frames(600);
  assert.equal(amps[left],0);
  assert.ok(count('Cu')>=1);
  assert.ok(charge(left)>0);
});
