// Fruit comes back on a picked bush 72 game h later; branches and stones stay gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { ENTITIES } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('regrow');
const finish = (s, sim) => { while (s.action) sim.tick(0, 0); };
const pick = id => { const s = newState(world, 'regrow-1', 'guide'); s.bag = {}; const sim = new Simulation(world, s), e = world.nearby(s.x, s.y, 400).find(x => x.id === id); s.facing = (Math.round(Math.atan2(e.y - s.y, e.x - s.x) / (Math.PI / 4)) + 8) % 8; sim.begin(id, 'collect'); finish(s, sim); return { s, sim }; };
const gone = (s, id) => Object.values(s.removed).some(c => c[id]);

test('picked fruit returns after regrowMs; saves validate meanwhile', () => {
  const { s, sim } = pick('starter:1');
  assert.ok(gone(s, 'starter:1'));
  assert.equal(Object.keys(s.regrowAt).length, 1);
  assert.ok(validState(s));
  const at = Object.values(s.regrowAt)[0];
  assert.equal(at - s.elapsedMs, ENTITIES.fruit_red.collect.regrowMs);
  s.elapsedMs = at - 1;
  sim.tick(0, 0);
  assert.ok(!gone(s, 'starter:1'));
  assert.deepEqual(s.regrowAt, {});
  assert.ok(validState(s));
});

test('branches and stones do not regrow; a save claiming they do is rejected', () => {
  for (const id of ['starter:0', 'starter:2']) {
    const { s } = pick(id);
    assert.ok(gone(s, id));
    assert.deepEqual(s.regrowAt, {});
    const [chunk] = Object.keys(s.removed);
    s.regrowAt[`${chunk}|${id}`] = s.elapsedMs + 1000;
    assert.ok(!validState(s));
  }
});
