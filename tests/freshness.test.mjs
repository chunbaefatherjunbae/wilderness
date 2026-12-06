// P2-M4 freshness: each fruit spoils 48 game h after picking; spoiled food is weaker and may make you ill; drying at a fire keeps it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { ITEMS, SPOIL } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('fresh');
const H = 3_600_000, SPOIL_MS = ITEMS.fruit_red.spoilMs;
const run = (runId = 'fresh-1') => { const s = newState(world, runId, 'botanist'); return { s, sim: new Simulation(world, s) }; };
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const fire = s => { s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + 10 * H }] }; };

test('ages: one per carried fruit, oldest first; spoiled after 48 h; saves validate', () => {
  const { s, sim } = run();
  s.bag = {};
  sim.devGive('fruit_red', 2);
  assert.deepEqual(s.ages, { fruit_red: [0, 0] });
  s.elapsedMs = 10 * H;
  sim.devGive('fruit_red', 1);
  assert.deepEqual(s.ages.fruit_red, [0, 0, 10 * H]);
  assert.equal(sim.freshCount('fruit_red'), 3);
  assert.match(sim.freshNote('fruit_red'), /38시간 뒤/);
  s.elapsedMs = SPOIL_MS;
  assert.equal(sim.freshCount('fruit_red'), 1);
  assert.match(sim.freshNote('fruit_red'), /2개 상함/);
  assert.ok(validState(s));
  sim.devGive('branch', 1);
  assert.equal(s.ages.branch, undefined); // items that keep carry no ages
});

test('eating takes the freshest; a spoiled one gives half the energy and sometimes the illness, fixed per meal', () => {
  const { s, sim } = run();
  const good = sim.toxicFruit() === 'fruit_red' ? 'fruit_yellow' : 'fruit_red';
  s.bag = {};
  sim.devGive(good, 1);
  s.elapsedMs = SPOIL_MS;
  sim.devGive(good, 1);
  s.body.energy = 0;
  sim.beginSelf('eat', good);
  assert.match(finish(s, sim).at(-1), /^[^상]/);
  assert.deepEqual(s.ages[good], [0]); // the fresh one was eaten
  const fresh = s.body.energy;
  s.body.energy = 0;
  sim.beginSelf('eat', good);
  assert.match(finish(s, sim).at(-1), /^상한/);
  assert.equal(s.body.energy, Math.round(ITEMS[good].food.energyMs * SPOIL.energy) - (fresh - ITEMS[good].food.energyMs));
  assert.equal(s.ages[good], undefined);
  assert.ok(validState(s));
  let ill = 0;
  for (let i = 0; i < 100; i++) {
    const { s, sim } = run(`fresh-ill-${i}`);
    s.bag = {};
    sim.devGive(good, 1);
    s.elapsedMs = SPOIL_MS;
    sim.beginSelf('eat', good);
    finish(s, sim);
    if (s.events.some(e => e.type === 'poison')) ill++;
  }
  assert.ok(ill > 30 && ill < 70, `ill ${ill}/100`);
});

test('drying at a lit fire swaps one fresh fruit for a dried one that never spoils and keeps its species', () => {
  const { s, sim } = run();
  s.bag = {};
  sim.devGive('fruit_red', 1);
  assert.equal(sim.beginSelf('dry', 'fruit_red'), '불이 붙은 모닥불 가까이에서 말릴 수 있다.');
  fire(s);
  assert.match(sim.beginSelf('dry', 'fruit_red'), /말리는 중/);
  assert.match(finish(s, sim).at(-1), /말렸다/);
  assert.deepEqual(s.bag, { fruit_red_dried: 1 });
  assert.deepEqual(s.ages, {});
  assert.ok(validState(s));
  s.elapsedMs += 2 * SPOIL_MS; // (time set directly: the rescue clock is not part of this check)
  assert.equal(sim.freshNote('fruit_red_dried'), '말린 열매. 상하지 않는다.');
  assert.equal(sim.foodNote('fruit_red_dried'), sim.foodNote('fruit_red'));
  sim.devGive('fruit_red', 1);
  s.elapsedMs += SPOIL_MS;
  fire(s);
  assert.equal(sim.beginSelf('dry', 'fruit_red'), '상한 열매는 말릴 수 없다.');
});

test('drop and pick up carry the ages: oldest dropped first, the pile spoils on, counts conserved', () => {
  const { s, sim } = run();
  s.bag = {};
  sim.devGive('fruit_red', 1);
  s.elapsedMs = 5 * H;
  sim.devGive('fruit_red', 2);
  sim.drop('fruit_red', 1);
  const pile = Object.values(s.placed).flat().find(p => p.kind === 'pile');
  assert.deepEqual(pile.ages, [0]);
  assert.deepEqual(s.ages.fruit_red, [5 * H, 5 * H]);
  sim.drop('fruit_red', 1);
  assert.deepEqual(pile.ages, [0, 5 * H]);
  assert.ok(validState(s));
  sim.begin(pile.id, 'pickup');
  finish(s, sim);
  assert.equal(s.bag.fruit_red, 3);
  assert.deepEqual(s.ages.fruit_red, [0, 5 * H, 5 * H]);
  assert.ok(validState(s));
});
