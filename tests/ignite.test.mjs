// Lighting fires (rules v26): a match always works; a bow drill needs a cord, takes longer and may fail; dead fires need fuel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { IGNITE, FACILITIES } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('ignite'), H = 3_600_000;
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const setup = (bag, runId = 'ig-1', prof = 'guide') => {
  const s = newState(world, runId, prof), sim = new Simulation(world, s);
  s.bag = bag;
  const fire = { id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 20, y: s.y, fuelUntilMs: 0, ready: true };
  s.placed = { [chunkKeyAt(fire.x, fire.y)]: [fire] };
  return { s, sim, fire };
};

test('match: one minute, one match, always lit for the full burn; saves validate before and after', () => {
  const { s, sim, fire } = setup({ matches: 2 });
  assert.ok(validState(s));
  assert.match(sim.begin(fire.id, 'ignite'), /성냥/);
  assert.equal(s.action.endMs - s.action.startMs, IGNITE.matchMs);
  assert.match(finish(s, sim).join(), /불이 붙었다/);
  assert.equal(s.bag.matches, 1);
  assert.equal(fire.fuelUntilMs, s.elapsedMs + FACILITIES.campfire.burnMs);
  assert.ok(validState(s));
  assert.match(sim.begin(fire.id, 'ignite'), /이미/);
});

test('bow drill: needs a cord, 30 min, chance grows with survival; failure uses nothing; fixed per action', () => {
  assert.match(setup({}).sim.begin(setup({}).fire.id, 'ignite'), /끈이 없다/);
  let lit = 0;
  for (let i = 0; i < 60; i++) {
    const { s, sim, fire } = setup({ rope: 1 }, `drill-${i}`);
    sim.begin(fire.id, 'ignite');
    assert.equal(s.action.endMs - s.action.startMs, IGNITE.drillMs);
    finish(s, sim);
    assert.equal(s.bag.rope, 1, 'the cord is kept');
    if (sim.lit(fire)) lit++; else assert.ok(fire.ready, 'still laid after a failure');
  }
  const p = IGNITE.drillBase + IGNITE.drillPerSurvival * 3; // guide: survival 3
  assert.ok(lit > 60 * (p - .2) && lit < 60 * Math.min(1, p + .2), `lit ${lit}/60`);
});

test('a burnt-out fire needs one fuel to relight and cannot be stoked while dead', () => {
  const { s, sim, fire } = setup({ matches: 2 });
  sim.begin(fire.id, 'ignite'); finish(s, sim);
  s.elapsedMs = fire.fuelUntilMs + 1;
  assert.match(sim.begin(fire.id, 'stoke'), /꺼져/);
  assert.match(sim.begin(fire.id, 'ignite'), /땔감이 없다/);
  s.bag.branch = 1;
  sim.begin(fire.id, 'ignite'); finish(s, sim);
  assert.ok(sim.lit(fire));
  assert.equal(s.bag.branch, undefined);
  assert.equal(fire.fuelUntilMs, s.elapsedMs + FACILITIES.campfire.stokeMs);
});
