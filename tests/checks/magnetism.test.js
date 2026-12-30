import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, W, run, count, parts, V } from './helpers.js';
import { electric, pump } from '../../src/sim/electrics.js';
import { emf, fieldAt, coupling } from '../../src/sim/magnetism.js';
import { WIRE, INVERTER, PUMP, WINDING } from '../../src/sim/grid.js';

test('force and torque agree with the gradient of magnetic coupling', () => {
  const a = {x:1,y:2,u:1,v:0}, b = {x:2,y:4,u:0,v:1};
  const c = coupling(a,b), h = 1e-6;
  const flux = p => fieldAt([p],b.x,b.y)[1];
  for (const [next, expected] of [[{x:a.x+h},c.fx],[{y:a.y+h},c.fy],[{u:Math.cos(h),v:Math.sin(h)},c.torque]]) {
    assert.ok(Math.abs((flux({...a,...next})-flux(a))/h-expected)<1e-5);
  }
  assert.ok(Math.abs(c.fx + coupling(b,a).fx)<1e-10);
});

test('induction needs motion, reverses polarity and resists movement', () => {
  Sim.loadPreset('blank');
  const rb = Sim.addBody(Sim.cellsRect(90,70,109,79));
  rb.magnet = 1;
  Sim.paint(112,75,'pickup',0);
  const i = 75*W+112;
  electric();
  assert.equal(emf[i],0);
  rb.b.setLinearVelocity(V(3,0));
  electric();
  const v = emf[i];
  assert.ok(Math.abs(v)>0.5);
  rb.b.setLinearVelocity(V(-3,0));
  electric();
  assert.equal(emf[i],-v);
  const snap = Sim.snapshot();
  Sim.restore(snap);
  assert.equal(parts()[0].magnet,1);
  run(1);
  assert.ok(parts()[0].b.getLinearVelocity().x > -3);
});

test('reversing a powered field coil reverses the pull on a magnet', () => {
  function speed(dir) {
    Sim.loadPreset('blank');
    const rb = Sim.addBody(Sim.cellsRect(90,70,109,79));
    rb.magnet = 1;
    Sim.paint(115,75,'coil',1);
    for (let y=74;y<=76;y++) for (let x=114;x<=116;x++) Sim.ddir[y*W+x]=dir;
    Sim.paint(117,75,'switch',0);
    run(1);
    return rb.b.getLinearVelocity().x;
  }
  assert.ok(speed(1)>0 && speed(2)<0);
});

test('the station lifts and returns water, removing magnetism cuts power', () => {
  Sim.loadPreset('station');
  run(300);
  assert.ok(count('water',{box:[167,30,217,58]})>200);
  assert.ok(count('water',{box:[174,74,187,96]})>10);
  assert.equal(Sim.fan[110*W+156],WINDING);
  parts()[1].magnet = 0;
  run(60); // The winding current decays after the magnetic drive disappears.
  assert.equal(Sim.lit[132*W+220],0);
});

test('horizontal pumps and inverters cannot wrap between rows', () => {
  Sim.loadPreset('blank');
  const i = 5*W;
  Sim.ddir[i]=2; Sim.fan[i]=INVERTER; Sim.fan[i-1]=WIRE;
  electric();
  assert.equal(Sim.lit[i-1],0);
  Sim.fan[i]=PUMP; Sim.dset[i]=1;
  Sim.fill(1,5,1,5,'water');
  pump(i);
  assert.equal(Sim.st[i-1],0);
});
