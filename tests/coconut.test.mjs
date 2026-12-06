// Palms (기본안 2026-12-06): climbing a palm in reach brings down coconuts (food and water); a slip bruises a leg;
// a picked palm is bare for COCONUT.regrowMs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, CHUNK } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { COCONUT, ITEMS } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('palms');
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const palms = (() => {
  const s = newState(world, 'p', 'guide');
  for (let r = 0; r < 4000; r += 200) {
    const found = world.nearby(s.x, s.y, r * TILE / 10).filter(e => e.kind === 'palm');
    if (found.length >= 30) return found;
  }
  throw new Error('no palms');
})();
const byPalm = (runId, palm) => {
  const s = newState(world, runId, 'guide'), sim = new Simulation(world, s);
  for (const [dx, dy] of [[0, 20], [20, 0], [0, -20], [-20, 0]]) {
    Object.assign(s, { x: palm.x + dx, y: palm.y + dy });
    if (sim.palmNear()?.id === palm.id) return { s, sim };
  }
  return undefined;
};

test('climbing: coconuts or a bruised leg; state stays valid; a picked palm is bare until it regrows; coconuts quench thirst', () => {
  assert.ok(ITEMS.coconut.food.waterMs > 0 && ITEMS.coconut.food.energyMs > 0);
  let got = 0, fell = 0;
  palms.slice(0, 30).forEach((palm, i) => {
    const at = byPalm(`climb-${i}`, palm);
    if (!at) return;
    const { s, sim } = at;
    s.bag = {}; s.ages = {};
    sim.beginSelf('climb', 0);
    assert.equal(s.action.endMs - s.action.startMs, COCONUT.climbMs);
    assert.ok(validState(s));
    finish(s, sim);
    assert.ok(validState(s));
    if (s.bag.coconut) {
      got++;
      assert.equal(s.bag.coconut, COCONUT.n);
      assert.match(sim.beginSelf('climb', 0), /이미 땄다/);
      s.elapsedMs += COCONUT.regrowMs;
      assert.equal(sim.beginSelf('climb', 0), '야자나무를 오르는 중…', 'bears again');
    } else {
      fell++;
      assert.ok(s.injuries.some(j => j.kind === 'bruise'));
    }
  });
  assert.ok(got > 0, JSON.stringify({ got, fell }));
  const s = newState(world, 'no-palm', 'guide'), sim = new Simulation(world, s);
  if (!sim.palmNear()) assert.equal(sim.beginSelf('climb', 0), '야자나무 곁에서 오를 수 있다.');
});
