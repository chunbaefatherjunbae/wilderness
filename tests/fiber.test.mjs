// P2 property crafting: a bush gives fibre only with a cutting tool (and is cleared), three fibres make cordage,
// and cordage works as a cord (faster building) like rope.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, isRemoved } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { GEAR } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('fiber');
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
/** A fresh run standing next to the nearest bush. */
function atBush() {
  const s = newState(world, 'fiber-1', 'botanist');
  s.bag = {};
  s.worn = {};
  const bush = world.nearby(s.x, s.y, 2000).filter(e => e.kind === 'bush').sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
  const sim = new Simulation(world, s);
  // Stand beside it on open ground.
  for (const [dx, dy] of [[20, 0], [-20, 0], [0, 20], [0, -20], [24, 24], [-24, -24]]) if (!world.blocked(bush.x + dx, bush.y + dy, s.removed)) { s.x = bush.x + dx; s.y = bush.y + dy; break; }
  return { s, sim, bush };
}

test('a bush is not a target without a blade; with one it is cut for fibre and cleared', () => {
  const { s, sim, bush } = atBush();
  assert.equal(sim.targetById(bush.id), undefined);
  s.bag = { knife: 1 };
  assert.ok(sim.targetById(bush.id), 'targetable with a cutting tool');
  assert.equal(sim.primary(bush), 'collect');
  assert.match(sim.begin(bush.id, 'collect'), /수풀을 베는 중/);
  assert.equal(finish(s, sim).at(-1), '식물 섬유 획득');
  assert.equal(s.bag.fiber, 1);
  assert.equal(s.bag.knife, 1, 'the tool is kept');
  assert.ok(isRemoved(s.removed, bush));
  assert.ok(validState(s));
});

test('cordage: three fibres, made on completion; it shortens building like rope', () => {
  const { s, sim } = atBush();
  s.bag = { fiber: 2 };
  assert.match(sim.craftProblem('cordage'), /식물 섬유 1개/);
  s.bag = { fiber: 3 };
  assert.match(sim.beginSelf('craft', 'cordage'), /노끈 만드는 중/);
  finish(s, sim);
  assert.deepEqual(s.bag, { cordage: 1 });
  const bed = bag => { const { s, sim } = atBush(); s.bag = bag; s.facing = [0, 2, 4, 6].find(f => { s.facing = f; return !sim.craftProblem('bed'); }) ?? 0; sim.beginSelf('craft', 'bed'); return s.action && s.action.endMs - s.action.startMs; };
  const plain = bed({ branch: 4 });
  assert.ok(plain, 'a bed can be built here');
  assert.equal(bed({ branch: 4, cordage: 1 }), Math.round(plain * GEAR.cord));
  assert.ok(validState(s));
});
