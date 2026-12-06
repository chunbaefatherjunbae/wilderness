// P2 tool wear: a sharp stone may break when used as a tool (fixed per use by the run RNG); the knife never does
// and is used first when both are carried.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { ITEMS } from '../dist/content/content.js';

const world = new World('tools');
const run = i => { const s = newState(world, `tools-${i}`, 'guide'); s.bag = {}; s.worn = {}; return { s, sim: new Simulation(world, s) }; };

test('sharp stone breaks about 20% of uses; the knife is used first and keeps', () => {
  let broke = 0;
  for (let i = 0; i < 400; i++) {
    const { s, sim } = run(i);
    s.bag = { sharp_stone: 1 };
    const msg = sim.useTool('cutting', i);
    if (msg) {
      broke++;
      assert.equal(msg, ' 쓰던 뗀석기가 부서졌다.');
      assert.equal(s.bag.sharp_stone, undefined);
    } else assert.equal(s.bag.sharp_stone, 1);
    s.bag = { sharp_stone: 1, knife: 1 };
    assert.equal(sim.useTool('cutting', i), '');
    assert.deepEqual(s.bag, { sharp_stone: 1, knife: 1 });
  }
  const p = ITEMS.sharp_stone.breakChance;
  assert.ok(Math.abs(broke / 400 - p) < .06, `${broke}/400`);
});
