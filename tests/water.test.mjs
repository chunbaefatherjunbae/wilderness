// P2-M4 water: untreated water risk (decided once, saved), bottles keep their count through fill/boil/drink.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { WATER_RISK } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('water');
const run = (runId, id = 'botanist') => { const s = newState(world, runId, id); return { s, sim: new Simulation(world, s) }; };
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const bottles = s => (s.bag.bottle ?? 0) + (s.bag.bottle_raw ?? 0) + (s.bag.bottle_boiled ?? 0);

test('raw bottle: drinking returns the empty bottle; some runs queue a waterborne illness, fixed per drink', () => {
  let ill = 0;
  for (let i = 0; i < 200; i++) {
    const { s, sim } = run(`run-w${i}`);
    s.bag = { bottle_raw: 1 };
    const water = s.body.water;
    sim.beginSelf('eat', 'bottle_raw');
    assert.deepEqual(finish(s, sim), ['떠 온 물을 마셨다.']);
    assert.deepEqual(s.bag, { bottle: 1 });
    assert.ok(s.body.water > water);
    if (s.events.some(e => e.type === 'waterborne')) ill++;
    assert.ok(validState(s));
  }
  // Botanist: survival 0 -> 15%.
  assert.ok(ill > 200 * .07 && ill < 200 * .25, `ill ${ill}/200`);
  // The guide's outdoor survival (3) cuts it by 75%.
  let guideIll = 0;
  for (let i = 0; i < 200; i++) {
    const { s, sim } = run(`run-w${i}`, 'guide');
    s.bag = { bottle_raw: 1 };
    sim.beginSelf('eat', 'bottle_raw');
    finish(s, sim);
    if (s.events.some(e => e.type === 'waterborne')) guideIll++;
  }
  assert.ok(guideIll < ill, `${guideIll} < ${ill}`);
});

test('waterborne onset: makes you ill within the onset window; boiled water never does', () => {
  for (let i = 0; i < 200; i++) {
    const { s, sim } = run(`run-w${i}`);
    s.bag = { bottle_raw: 1 };
    sim.beginSelf('eat', 'bottle_raw');
    finish(s, sim);
    const ev = s.events.find(e => e.type === 'waterborne');
    if (!ev) continue;
    assert.ok(ev.at - s.elapsedMs >= WATER_RISK.onsetMinMs - 60_000 && ev.at - s.elapsedMs <= WATER_RISK.onsetMaxMs);
    while (!s.body.sick) sim.tick(0, 0);
    assert.ok(s.body.sick > 0);
    break;
  }
  for (let i = 0; i < 100; i++) {
    const { s, sim } = run(`run-w${i}`);
    s.bag = { bottle_boiled: 1 };
    sim.beginSelf('eat', 'bottle_boiled');
    finish(s, sim);
    assert.ok(!s.events.some(e => e.type === 'waterborne'));
  }
});

test('fill needs water in reach and an empty bottle; boil needs a lit fire; the bottle count never changes', () => {
  const { s, sim } = run('run-fill');
  s.bag = { bottle: 1 };
  if (!sim.waterNear()) assert.equal(sim.beginSelf('fill', 'bottle'), '물가 가까이에서 담을 수 있다.');
  assert.equal(sim.beginSelf('boil', 'bottle_raw'), '끓일 물이 없다.');
  // Stand next to water.
  const w = world.nearby(s.x, s.y, 4000).find(e => e.kind === 'water');
  assert.ok(w, 'water near the start');
  Object.assign(s, { x: w.x, y: w.y + 20 });
  if (!sim.waterNear()) Object.assign(s, { x: w.x + 20, y: w.y });
  assert.ok(sim.waterNear());
  sim.beginSelf('fill', 'bottle');
  assert.deepEqual(finish(s, sim), ['물병에 물을 담았다. 끓이지 않으면 탈이 날 수 있다.']);
  assert.deepEqual(s.bag, { bottle_raw: 1 });
  assert.equal(sim.beginSelf('boil', 'bottle_raw'), '불이 붙은 모닥불 가까이에서 끓일 수 있다.');
  // A lit campfire right here (placed directly: building one is tested elsewhere).
  s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + 3_600_000 }] };
  assert.ok(sim.fireNear());
  sim.beginSelf('boil', 'bottle_raw');
  assert.deepEqual(finish(s, sim), ['물을 끓였다. 이제 안심하고 마실 수 있다.']);
  assert.equal(s.bag.bottle_boiled, 1);
  assert.equal(bottles(s), 1);
  assert.ok(validState(s));
});

test('half bottle: a nearly full body drinks half and keeps the rest; the half bottle boils and empties into the same bottle', async () => {
  const { MAX } = await import('../dist/simulation/body.js');
  const { s, sim } = run('run-half');
  s.bag = { bottle_boiled: 1 };
  s.body = { ...s.body, water: MAX.water - 3_000_000 };
  sim.beginSelf('eat', 'bottle_boiled');
  assert.deepEqual(finish(s, sim), ['물을 반만 마시고 나머지는 남겨 두었다.']);
  assert.deepEqual(s.bag, { bottle_boiled_half: 1 });
  assert.equal(s.body.water, MAX.water);
  s.body = { ...s.body, water: 0 };
  sim.beginSelf('eat', 'bottle_boiled_half');
  assert.deepEqual(finish(s, sim), ['깨끗한 물을 마셨다.']);
  assert.deepEqual(s.bag, { bottle: 1 });
  assert.equal(s.body.water, 10_800_000);
  // A thirsty body still drinks a full bottle whole.
  s.bag = { bottle_raw: 1 };
  sim.beginSelf('eat', 'bottle_raw');
  finish(s, sim);
  assert.deepEqual(s.bag, { bottle: 1 });
  // Boiling takes a full raw bottle first, then a half one.
  s.bag = { bottle_raw_half: 1 };
  s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + 3_600_000 }] };
  sim.beginSelf('boil', 'bottle_raw_half');
  while (s.action) sim.compress(1e9).messages;
  assert.deepEqual(s.bag, { bottle_boiled_half: 1 });
  assert.ok(validState(s));
});
