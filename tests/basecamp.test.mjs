// P2-M5 expedition camp (GDD G02: the EXP camp exists in the world): placement, one-time search, memory hint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, dist } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { BASECAMP } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

test('the camp is fixed by the seed, reachable, 60-120 tiles from the start, and a world entity', () => {
  let found = 0;
  for (const seed of ['camp-a', 'camp-b', 'camp-c', 'camp-d']) {
    const w = new World(seed), again = new World(seed);
    if (!w.baseCamp) continue;
    found++;
    assert.deepEqual(w.baseCamp, again.baseCamp);
    const d = dist(w.baseCamp, w.start) / TILE;
    assert.ok(d >= 59 && d <= 121, `${seed}: ${d}`);
    assert.ok(w.reachable(Math.floor(w.baseCamp.x / TILE), Math.floor(w.baseCamp.y / TILE)));
    assert.ok(w.nearby(w.baseCamp.x, w.baseCamp.y, 10).some(e => e.id === 'basecamp' && e.kind === 'basecamp'));
  }
  assert.ok(found >= 3, `camps found ${found}/4`);
});

test('search once: loot fixed per run, never twice, overflow left at your feet; hint from where you woke', () => {
  const w = new World('camp-a');
  const at = runId => {
    const s = newState(w, runId, 'guide'), sim = new Simulation(w, s);
    Object.assign(s, { x: w.baseCamp.x + 20, y: w.baseCamp.y });
    if (w.blocked(s.x, s.y, s.removed)) Object.assign(s, { x: w.baseCamp.x, y: w.baseCamp.y + 20 });
    return { s, sim };
  };
  const a = at('run-c'), b = at('run-c');
  assert.equal(a.sim.primary(a.sim.targetById('basecamp')), 'search');
  for (const { s, sim } of [a, b]) {
    s.bag = {};
    sim.begin('basecamp', 'search');
    while (s.action) sim.tick(0, 0);
  }
  assert.deepEqual(a.s.bag, b.s.bag, 'same run, same loot');
  assert.ok(Object.keys(a.s.bag).every(k => BASECAMP.loot.some(l => l.item === k)));
  assert.equal(a.s.campLooted, true);
  assert.equal(a.sim.begin('basecamp', 'search'), '이미 뒤진 곳이다.');
  assert.equal(a.sim.primary(a.sim.targetById('basecamp')), 'inspect');
  assert.ok(validState(a.s));
  // Guide (terrain knowledge) remembers direction and distance; a botanist only the direction.
  assert.match(a.sim.campHint(), /^깨어난 곳에서 대략 (동|서|남|북|북동|북서|남동|남서)쪽, 걸어서 약 \d+시간 \(이미 뒤졌다\)$/);
  const bot = new Simulation(w, newState(w, 'run-b', 'botanist'));
  assert.match(bot.campHint(), /^깨어난 곳에서 대략 (동|서|남|북|북동|북서|남동|남서)쪽$/);
  // A full bag: found items are put down, not lost.
  const full = at('run-c');
  full.s.bag = { stone: 9 };
  full.sim.begin('basecamp', 'search');
  while (full.s.action) full.sim.tick(0, 0);
  const onGround = Object.values(full.s.placed).flat().reduce((n, p) => n + (p.n ?? 0), 0), inBag = Object.entries(full.s.bag).filter(([k]) => k !== 'stone').length;
  assert.equal(onGround + inBag, Object.keys(a.s.bag).length);
});
