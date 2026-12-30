import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, parts, run, W, V, S } from './helpers.js';
import { amps, volts } from '../../src/sim/power.js';
import { electric } from '../../src/sim/electrics.js';
import { emf } from '../../src/sim/magnetism.js';

const at = (x,y) => y*W+x;
const src = at(80,60), load = at(80,80);
const close = (a,b,tol=1e-5) => assert.ok(Math.abs(a-b)<tol, a+' vs '+b);
function loop(source,element,value) {
  Sim.loadPreset('blank');
  Sim.setPaintDir(1);
  for (let x=60; x<=100; x++) for (const y of [60,80]) Sim.paint(x,y,'cable',0);
  for (let y=61; y<80; y++) for (const x of [60,100]) Sim.paint(x,y,'cable',0);
  Sim.paint(80,60,source,0);
  Sim.paint(80,80,element,0,value);
}

test('series and parallel loads obey Ohm and Kirchhoff laws, opening the loop cuts current', () => {
  loop('battery','resistor',10);
  electric();
  // 120 perimeter cells minus two component sites and two terminal breaks.
  close(amps[src],12/(10.5+0.116));
  close(volts[load],-amps[src]*10);
  for (let x=61;x<100;x++) Sim.paint(x,70,'cable',0);
  Sim.paint(80,70,'resistor',0,10);
  electric();
  const parallel=1/(1/10.038+1/10.058);
  close(amps[src],12/(0.5+0.058+parallel));
  close(amps[src]+amps[load]+amps[at(80,70)],0);
  Sim.paint(70,60,'breaker',0,0);
  electric();
  close(amps[src],0);
  close(volts[src],-12);
});

test('RC charging and RL buildup follow backward Euler, with state surviving rewind', () => {
  loop('battery','capacitor',100);
  Sim.paint(70,60,'resistor',0,10);
  for(let k=0;k<60;k++) electric();
  close(-volts[load],12*(1-(1+1/(6*(10.5+0.114)))**-60));
  const snap=Sim.snapshot();
  electric();
  const current = amps[src];
  Sim.restore(snap);
  electric();
  close(amps[src],current);
  loop('battery','inductor',200);
  electric();
  close(amps[src],12/(12.6+0.116));
  for(let k=0;k<59;k++) electric();
  close(amps[src],12/0.716*(1-(1+0.716/12)**-60));
});

test('a hand-built generator has open voltage and stronger braking under a heavier load', () => {
  function coast(resistance) {
    loop('winding','resistor',resistance);
    const disc=Sim.addBody(Sim.cellsDisc(80,65,7));
    disc.magnet = 1;
    Sim.makeJoint('hinge',disc,null,V(80*S,65*S));
    disc.b.setAngularVelocity(6);
    if (!resistance) Sim.paint(70,60,'breaker',0,0);
    let energy=0,peak=0;
    for(let k=0;k<120;k++) {
      run(1);
      peak=Math.max(peak,Math.abs(emf[src]));
      energy+=volts[load]*amps[load]/60;
    }
    assert.ok(peak>0.5);
    return {energy,speed:Math.abs(disc.b.getAngularVelocity())};
  }
  const open=coast(0), light=coast(50), heavy=coast(3);
  close(open.energy,0);
  assert.ok(open.speed>light.speed && light.speed>heavy.speed);
  assert.ok(heavy.energy>0.1);
  assert.ok(heavy.speed < open.speed/2);
});

test('the capacitor motor starts from rest, turns a generator and supplies an interruptible load', () => {
  Sim.loadPreset('alternator');
  close(parts()[0].b.getAngularVelocity(),0);
  run(180);
  assert.ok(Math.abs(parts()[1].b.getAngle())>2*Math.PI);
  let energy=0;
  const r=at(216,83);
  for(let k=0;k<120;k++) { run(1); energy+=volts[r]*amps[r]/60; }
  assert.ok(energy>1);
  Sim.dset[at(186,51)]=0;
  run(1);
  close(amps[r],0);
});
