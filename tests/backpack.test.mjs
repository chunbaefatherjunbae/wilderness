// P2 storage gear: a carried backpack raises bag volume and comfortable load; it cannot be dropped while it holds
// more than the bag alone could (items never vanish).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { CARRY, ITEMS } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('pack');
const run = () => { const s = newState(world, 'run-pack', 'botanist'); return { s, sim: new Simulation(world, s) }; };

test('a worn backpack adds volume and comfortable load; one in the bag does nothing', () => {
  const { s, sim } = run();
  s.bag = {};
  s.worn = {};
  assert.deepEqual(sim.limits(), CARRY);
  s.bag = { backpack: 1 };
  assert.deepEqual(sim.limits(), CARRY);
  assert.equal(sim.wear('backpack'), '배낭을 착용했다.');
  assert.deepEqual(s.bag, {});
  assert.equal(s.worn.back, 'backpack');
  // Worn mass is still carried: it takes from the bag's mass limits.
  assert.equal(sim.limits().volumeMl, CARRY.volumeMl + ITEMS.backpack.pack.volumeMl);
  assert.equal(sim.limits().comfortG, CARRY.comfortG + ITEMS.backpack.pack.comfortG - ITEMS.backpack.massG);
  assert.equal(sim.limits().maxG, CARRY.maxG - ITEMS.backpack.massG);
  assert.ok(validState(s));
});

test('more fits with the pack on; it cannot come off while the rest would not fit; items never vanish', () => {
  const { s, sim } = run();
  s.bag = { branch: 20 }; // 12 L of branches: over the 8 L bag, within 15 L
  s.worn = { back: 'backpack' };
  assert.equal(sim.unwear('back'), '배낭을 벗으려면 먼저 짐을 줄여야 한다.');
  assert.equal(s.worn.back, 'backpack');
  s.bag.branch = 5;
  assert.equal(sim.unwear('back'), '배낭을 벗어 가방에 넣었다.');
  assert.deepEqual(s.worn, {});
  assert.equal(s.bag.backpack, 1);
  assert.equal(sim.drop('backpack', 1), '배낭 1개를 내려놓았다.');
  assert.equal(Object.values(s.placed).flat().find(p => p.item === 'backpack').n, 1);
  assert.ok(validState(s));
});

test('gloves and boots: one per slot; worn gloves cut knapping cuts, worn boots cut trips; saves check slots', () => {
  const { s, sim } = run();
  s.bag = { gloves: 1, boots: 2 };
  s.worn = {};
  assert.equal(sim.wear('boots'), '등산화를 착용했다.');
  assert.equal(sim.wear('boots'), '먼저 등산화를 벗어야 한다.');
  assert.equal(sim.wear('gloves'), '작업 장갑을 착용했다.');
  assert.deepEqual(s.worn, { feet: 'boots', hands: 'gloves' });
  assert.deepEqual(s.bag, { boots: 1 });
  assert.ok(validState(s));
  assert.equal(validState({ ...s, worn: { hands: 'boots' } }), false);
  assert.equal(validState({ ...s, worn: { tail: 'gloves' } }), false);
  assert.equal(sim.wear('knife'), '');
});

test('worn effects: gloves make knapping cuts rarer, boots make trips rarer (same moments, same RNG)', () => {
  const count = (worn, f) => {
    const { s, sim } = run();
    s.worn = worn;
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      s.elapsedMs = i * 60_000;
      s.injuries = [];
      if (f(sim)) n++;
    }
    return n;
  };
  const cut = sim => sim.knapCut('sharp_stone') !== '';
  const bare = count({}, cut), gloved = count({ hands: 'gloves' }, cut);
  assert.ok(bare > 100 && gloved < bare * .5, `${gloved} vs ${bare}`);
  // Trips need rough ground: stand on the first mud tile found near the start.
  const { s } = run(), T = TILE;
  let spot;
  for (let r = 0; r < 300 && !spot; r++) for (let d = -r; d <= r && !spot; d++) for (const [cx, cy] of [[d, -r], [d, r], [-r, d], [r, d]]) {
    const x = Math.floor(s.x / T) + cx, y = Math.floor(s.y / T) + cy;
    if (world.terrain(x, y) === 'mud') { spot = { x: x * T + T / 2, y: y * T + T / 2 }; break; }
  }
  assert.ok(spot, 'a mud tile near the start');
  const trip = sim => { Object.assign(sim.state, spot); return sim.trip().length > 0; };
  const barefoot = count({}, trip), booted = count({ feet: 'boots' }, trip);
  assert.ok(booted < barefoot, `${booted} vs ${barefoot}`);
});
