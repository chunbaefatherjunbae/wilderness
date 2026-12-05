// P2 storage gear: a carried backpack raises bag volume and comfortable load; it cannot be dropped while it holds
// more than the bag alone could (items never vanish).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { CARRY, ITEMS } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('pack');
const run = () => { const s = newState(world, 'run-pack', 'botanist'); return { s, sim: new Simulation(world, s) }; };

test('a backpack adds volume and comfortable load; one pack counts', () => {
  const { s, sim } = run();
  s.bag = {};
  assert.deepEqual(sim.limits(), CARRY);
  s.bag = { backpack: 2 };
  assert.equal(sim.limits().volumeMl, CARRY.volumeMl + ITEMS.backpack.pack.volumeMl);
  assert.equal(sim.limits().comfortG, CARRY.comfortG + ITEMS.backpack.pack.comfortG);
  assert.equal(sim.limits().maxG, CARRY.maxG);
  assert.ok(validState(s));
});

test('more fits with the pack; it cannot come off while the rest would not fit', () => {
  const { s, sim } = run();
  s.bag = { backpack: 1, branch: 20 }; // 12 L of branches + 0.5 L pack: over the 8 L bag, within 15 L
  assert.ok(sim.limits().volumeMl >= 12_500);
  assert.equal(sim.drop('backpack', 1), '배낭을 내려놓으려면 먼저 짐을 줄여야 한다.');
  assert.equal(s.bag.backpack, 1);
  s.bag.branch = 5;
  assert.equal(sim.drop('backpack', 1), '배낭 1개를 내려놓았다.');
  assert.equal(s.bag.backpack, undefined);
  assert.equal(Object.values(s.placed).flat().find(p => p.item === 'backpack').n, 1);
});
