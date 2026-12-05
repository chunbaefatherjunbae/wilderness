import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, SIZE } from '../dist/world/world.js';
import { Simulation, newState, STEP } from '../dist/simulation/simulation.js';
import { validState } from '../dist/storage/schema.js';
test('100 seeds: valid terrain start, passable connected candidate and bounded world', () => {
  for (let i = 0; i < 100; i++) {
    const w = new World('test-' + i), s = newState(w);
    assert.equal(w.blocked(s.x, s.y, s.collected), false, 'seed ' + i);
    assert.ok(w.sites.length >= 2);
    assert.ok(new Simulation(w, s).target(), 'initial resource ' + i);
    assert.ok(w.sites.every(p => !w.blocked(p.x, p.y, s.collected)));
    assert.ok(w.sites.every(p => w.walkable(Math.floor(p.x / TILE), Math.floor(p.y / TILE))));
    assert.equal(w.walkable(-1, 0), false);
    assert.equal(w.walkable(SIZE, 0), false)
  }
});
test('seed reproducibility and chunk generation order', () => {
  const a = new World('same'), b = new World('same');
  assert.deepEqual(a.start, b.start);
  assert.deepEqual(a.sites, b.sites);
  const chunks = [[1, 2], [4, 3], [7, 7]];
  for (const p of chunks) b.chunk(...p);
  for (const p of chunks.reverse()) assert.deepEqual(a.chunk(...p), b.chunk(...p));
  a.cache.clear();
  assert.deepEqual(a.chunk(1, 2), b.chunk(1, 2));
});
test('harvesting is unique and survives chunk reload & save restore', () => {
  const w = new World('harvest'), s = newState(w), sim = new Simulation(w, s);
  let e = sim.target();
  assert.ok(e);
  assert.ok(['stone', 'branch', 'fruit'].includes(e.kind));
  assert.match(sim.interact(e.id, 'collect'), /획득/);
  assert.equal(s.bag[e.kind], 1);
  assert.doesNotMatch(sim.interact(e.id, 'collect'), /획득/);
  w.cache.clear();
  assert.notEqual(sim.target()?.id, e.id);
  const state = JSON.parse(JSON.stringify(s));
  assert.ok(validState(state));
  const sim2 = new Simulation(new World(s.config.seed), state);
  assert.notEqual(sim2.target()?.id, e.id);
});
test('fixed tick time and movement, no advancement without tick', () => {
  const w = new World('clock'), s = newState(w), sim = new Simulation(w, s);
  for (let i = 0; i < 30; i++)sim.tick(0, 0);
  assert.equal(s.elapsedMs, 72000, '1 real second = 72 game seconds at 20 min/day, exact integer');
  assert.equal(s.activeTicks, 30);
  const t = s.elapsedMs;
  sim.tick(NaN, 0);
  assert.equal(s.elapsedMs, t);
  assert.equal(s.activeTicks, 30);
  const d = s.distance;
  for (let i = 0; i < 30; i++)sim.tick(1, 0);
  assert.ok(s.distance > d);
  assert.ok(s.distance - d <= 82.001);
});
test('collision against water and boundary', () => {
  const w = new World('collision'), s = newState(w);
  assert.ok(w.blocked(2, 2, {}));
  let p;
  for (let y = 3; y < SIZE - 3 && !p; y++) {
    const x = Math.round(w.river(y));
    if (w.terrain(x, y) === 'water') p = { x: (x + .5) * TILE, y: (y + .5) * TILE }
  }
  assert.ok(p);
  assert.ok(w.blocked(p.x, p.y, s.collected));
});
test('invalid snapshot rejection', () => {
  const s = newState(new World('save'));
  assert.ok(validState(s));
  assert.equal(validState({ ...s, elapsedMs: NaN }), false);
  assert.equal(validState({ ...s, elapsedMs: 1.5 }), false, 'integer game ms');
  assert.equal(validState({ ...s, activeTicks: -1 }), false);
  assert.equal(validState({ ...s, config: { ...s.config, startMinuteOfDay: 1440 } }), false);
  assert.equal(validState({ ...s, bag: { fruit: -1 } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, generatorVersion: 1.5 } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, dayMinutes: 10 } }), false, 'unvalidated time mode');
  assert.equal(validState({ ...s, config: undefined }), false);
});

test('explicit action target survives nearest-target changes and rejects out-of-range targets', () => {
  const w = new World('target-lock'), s = newState(w), sim = new Simulation(w, s);
  // Controlled neighboring entities: exercise exactly the range and identity rules.
  const a = { id: '1:1:branch', kind: 'branch', x: s.x + 18, y: s.y, radius: 0, variant: 0 };
  const b = { id: '1:2:fruit', kind: 'fruit', x: s.x + 38, y: s.y, radius: 0, variant: 0 };
  w.nearby = () => [a, b];
  assert.equal(sim.target().id, a.id);
  s.x += 35;
  assert.equal(sim.target().id, b.id);
  assert.equal(sim.targetById(a.id).id, a.id);
  assert.match(sim.interact(a.id, 'collect'), /획득/);
  assert.equal(s.bag.branch, 1);
  assert.equal(s.bag.fruit, undefined);
  assert.equal(sim.targetById(a.id), undefined);
  s.x += 100;
  assert.doesNotMatch(sim.interact(b.id, 'collect'), /획득/);
  assert.equal(s.bag.fruit, undefined);
});
test('malformed collection and inventory containers are rejected', () => {
  const s = newState(new World('malformed'));
  for (const bad of [[], [true], new Map(), { oops: true }, { '1:2:tree': true }]) assert.equal(validState({ ...s, collected: bad }), false);
  for (const bad of [[], [1], new Map(), { unknown: 1 }, { fruit: 1.5 }]) assert.equal(validState({ ...s, bag: bad }), false);
  assert.ok(validState({ ...s, collected: { 'starter:1': true, '3:4:fruit': true }, bag: { fruit: 2 } }));
});
test('invalid collision coordinates cannot be entered', () => {
  const w = new World('bad-position');
  assert.equal(w.blocked(NaN, 20, {}), true);
  assert.equal(w.blocked(20, Infinity, {}), true);
});

test('5 seeds: collision-aware route exists to all advertised sites on a conservative 16-unit lattice', () => {
  const step = 16, width = SIZE * TILE / step, dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let i = 0; i < 5; i++) {
    const w = new World('route-' + i), s = newState(w), remaining = new Set(w.sites.map(p => p.y / step * width + p.x / step));
    const start = s.y / step * width + s.x / step, visited = new Uint8Array(width * width), queue = [start];
    visited[start] = 1;
    for (let j = 0; j < queue.length && remaining.size; j++) {
      const n = queue[j], x = n % width, y = Math.floor(n / width);
      remaining.delete(n);
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy, k = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= width || visited[k]) continue;
        if (w.blocked(nx * step, ny * step, s.collected) || [.25, .5, .75].some(t => w.blocked((x + dx * t) * step, (y + dy * t) * step, s.collected))) continue;
        visited[k] = 1;
        queue.push(k);
      }
    }
    assert.equal(remaining.size, 0, `route-${i}: unreachable sites ${[...remaining]}`);
  }
});
