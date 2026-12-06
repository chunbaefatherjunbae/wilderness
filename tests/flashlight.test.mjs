// P2-M6 2nd: a carried flashlight lights the dark like a fire while awake, until its 8 h battery runs out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { FLASHLIGHT, PERCEPTION } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, world = new World('torch');
/** A run at 22:00 (night), bag emptied. */
function night() {
  const s = newState(world, 'torch-1', 'guide');
  s.bag = {};
  s.worn = {};
  s.elapsedMs = 14 * H; // start 08:00 + 14 h
  return { s, sim: new Simulation(world, s) };
}

test('dark without it; with it the reach is full and the battery drains only while it is on', () => {
  const { s, sim } = night();
  assert.ok(sim.dark());
  assert.ok(sim.reach() < PERCEPTION.reach);
  s.bag = { flashlight: 1 };
  assert.equal(sim.dark(), false);
  assert.equal(sim.reach(), PERCEPTION.reach);
  const before = s.battery;
  for (let i = 0; i < 30; i++) sim.tick(0, 0); // one real second awake
  assert.ok(s.battery < before);
  assert.equal(before - s.battery, s.elapsedMs - 14 * H);
  assert.ok(validState(s));
  // Asleep it is off.
  const b = s.battery;
  sim.beginSelf('sleep', 1);
  while (s.action) sim.compress(60_000);
  assert.equal(s.battery, b);
});

test('the battery runs out once, with a message; then it is dark again; saves bound the battery', () => {
  const { s, sim } = night();
  s.bag = { flashlight: 1 };
  s.battery = 1000;
  const out = [];
  for (let i = 0; i < 30; i++) out.push(...sim.tick(0, 0));
  assert.deepEqual(out.filter(m => m.includes('배터리')), ['손전등 배터리가 다 됐다.']);
  assert.equal(s.battery, 0);
  assert.ok(sim.dark());
  assert.ok(validState(s));
  assert.equal(validState({ ...s, battery: FLASHLIGHT.batteryMs + 1 }), false);
  assert.equal(validState({ ...s, battery: -1 }), false);
});

test('torches: light the dark when there is no flashlight; each burns TORCH.burnMs; rain puts them out; crafted from wood and fibre', async () => {
  const { TORCH, RECIPES } = await import('../dist/content/content.js');
  assert.deepEqual(RECIPES.torch.inputs, [{ tag: 'wood', n: 1 }, { tag: 'fiber', n: 1 }]);
  const { s, sim } = night();
  sim.raining = () => false;
  s.bag = { torch_wood: 2 };
  assert.equal(sim.dark(), false);
  const start = s.elapsedMs;
  const out = [];
  while (s.elapsedMs - start < TORCH.burnMs + 60_000) out.push(...sim.tick(0, 0));
  assert.equal(s.bag.torch_wood, 1, 'one burnt');
  assert.equal(out.filter(m => m === '어두워 횃불에 불을 붙였다.').length, 1, 'lit once; the next catches from it');
  assert.ok(out.includes('횃불이 다 타서 새 횃불에 옮겨 붙였다.'));
  assert.ok(validState(s));
  s.bag.flashlight = 1;
  const t = s.torchMs, b = s.battery;
  for (let i = 0; i < 30; i++) sim.tick(0, 0);
  assert.equal(s.torchMs, t, 'the flashlight goes first');
  assert.ok(s.battery < b);
  delete s.bag.flashlight;
  sim.raining = () => true;
  assert.ok(sim.dark(), 'rain puts a torch out');
});
