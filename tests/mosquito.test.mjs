// Mosquitoes (기본안 2026-12-06): night hours by mud or fresh water without a lit fire close by may queue a fever 1-3 days later.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { MOSQUITO } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('water');
const H = 3_600_000;
const atWater = (runId, fire = false) => {
  const s = newState(world, runId, 'guide'), sim = new Simulation(world, s);
  const w = world.nearby(s.x, s.y, 4000).find(e => e.kind === 'water');
  Object.assign(s, { x: w.x, y: w.y + 20 });
  s.config.startMinuteOfDay = 20 * 60; // night
  if (fire) s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: 20 * H }] };
  return { s, sim };
};
const fevers = s => s.events.filter(e => e.type === 'fever');

test('a night by water without a fire may queue a fever days later; a lit fire keeps them off; day is safe', () => {
  let queued = 0;
  for (let i = 0; i < 30; i++) {
    const { s, sim } = atWater(`mos-${i}`);
    assert.ok(sim.mosquitoes());
    sim.devSkip(9 * H, true);
    assert.ok(validState(s));
    for (const e of fevers(s)) assert.ok(e.at - 9 * H >= MOSQUITO.onsetMinMs - 9 * H && e.at <= 9 * H + MOSQUITO.onsetMaxMs);
    queued += fevers(s).length;
  }
  assert.ok(queued > 0 && queued < 30 * 9, String(queued));
  for (let i = 0; i < 10; i++) {
    const { s, sim } = atWater(`mos-${i}`, true);
    assert.ok(!sim.mosquitoes());
    for (let h = 0; h < 9; h++) {
      const before = fevers(s).length;
      sim.devSkip(H, true);
      if (!sim.mosquitoes()) assert.equal(fevers(s).length, before, 'smoke keeps them off'); // a storm may drown the fire
    }
  }
  const { s, sim } = atWater('mos-day');
  s.config.startMinuteOfDay = 10 * 60;
  assert.ok(!sim.mosquitoes());
});

test('the fever comes: illness and a message', () => {
  for (let i = 0; i < 30; i++) {
    const { s, sim } = atWater(`mos-${i}`);
    sim.devSkip(9 * H, true);
    if (!fevers(s).length) continue;
    const out = sim.devSkip(MOSQUITO.onsetMaxMs, false);
    assert.ok(out.some(m => m.includes('열이 오른다')) || s.lifecycle !== 'active', out.join('|'));
    return;
  }
  assert.fail('no fever in 30 runs');
});
