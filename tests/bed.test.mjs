// P2 camp facility: a branch bed (4 wood, no tool) placed in front of you; sleeping beside it improves sleep quality
// and it stacks with a shelter and a fire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { FACILITIES } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

test('bed: built from wood only, consumed on completion, improves rest quality, saved', () => {
  const world = new World('bed'), s = newState(world, 'run-bed', 'guide'), sim = new Simulation(world, s);
  s.bag = { branch: 3 };
  assert.match(sim.beginSelf('craft', 'bed'), /나무 재료/);
  s.bag = { branch: 4 };
  const before = sim.restQuality();
  assert.ok(!sim.beginSelf('craft', 'bed').includes('없'));
  while (s.action) sim.tick(0, 0);
  assert.deepEqual(s.bag, {});
  const bed = Object.values(s.placed).flat().find(p => p.kind === 'bed');
  assert.ok(bed && bed.id.startsWith('bed:'));
  Object.assign(s, { x: bed.x, y: bed.y });
  assert.equal(sim.restQuality(), before * FACILITIES.bed.sleepQuality);
  assert.ok(validState(s));
});
