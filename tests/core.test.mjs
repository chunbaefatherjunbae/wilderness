import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, SIZE, CHUNKS } from '../dist/world/world.js';
import { Simulation, newState, STEP } from '../dist/simulation/simulation.js';
import { validState } from '../dist/storage/schema.js';
import { validateContent } from '../dist/content/content.js';
import { schedule, takeDue } from '../dist/core/events.js';

test('20 seeds: playable start, POIs on the reachable landmass, natural boundary, fast generation', () => {
  const ms = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now(), w = new World('test-' + i);
    ms.push(performance.now() - t0);
    const s = newState(w), tile = p => [Math.floor(p.x / TILE), Math.floor(p.y / TILE)];
    assert.equal(w.blocked(s.x, s.y, s.removed), false, 'seed ' + i);
    assert.ok(w.reachable(...tile(w.start)));
    assert.ok(new Simulation(w, s).target(), 'initial resource ' + i);
    assert.ok(w.pois.length >= 60, `seed ${i}: ${w.pois.length} POIs`);
    assert.ok(w.pois.every(p => w.reachable(...tile(p)) && w.walkable(...tile(p))));
    assert.ok(w.rescueSites.length >= 8, `seed ${i}: ${w.rescueSites.length} rescue sites`);
    assert.ok(w.rescueSites.every(p => w.reachable(...tile(p)) && ['clearing', 'sand'].includes(w.terrain(...tile(p)))));
    for (let k = 0; k < SIZE; k += 7) for (const [x, y] of [[k, 0], [k, SIZE - 1], [0, k], [SIZE - 1, k]]) assert.equal(w.walkable(x, y), false, `edge ${x},${y}`);
    assert.ok(['sea', 'rock'].includes(w.terrain(0, 0)));
    assert.equal(w.walkable(-1, 0), false);
  }
  // Desktop budget; phones are slower (measured on device separately).
  assert.ok(Math.max(...ms) < 1500, `generation ms ${ms.map(Math.round)}`);
});
test('seed reproducibility, chunk generation order, starter tiles never overlap generated entities', () => {
  const a = new World('same'), b = new World('same');
  assert.deepEqual([a.start, a.pois, a.sides], [b.start, b.pois, b.sides]);
  for (let y = 0; y < SIZE; y += 13) for (let x = 0; x < SIZE; x += 11) assert.equal(a.terrain(x, y), b.terrain(x, y));
  const chunks = [[1, 2], [40, 30], [CHUNKS - 1, 7]];
  for (const p of chunks) b.chunk(...p);
  for (const p of chunks.reverse()) assert.deepEqual(a.chunk(...p), b.chunk(...p));
  a.cache.clear();
  assert.deepEqual(a.chunk(1, 2), b.chunk(1, 2));
  for (let i = 0; i < 10; i++) {
    const w = new World('overlap-' + i), all = w.nearby(w.start.x, w.start.y, 96).filter(e => e.kind !== 'tree');
    const spots = new Map();
    for (const e of all) { const k = e.x + ',' + e.y; assert.ok(!spots.has(k), `seed ${i}: ${spots.get(k)} and ${e.id} share a tile`); spots.set(k, e.id) }
  }
});
test('collect is a timed action: completes via the event queue once, survives chunk reload and save restore', () => {
  const w = new World('harvest'), s = newState(w), sim = new Simulation(w, s);
  const e = sim.target();
  assert.ok(e && ['stone', 'branch', 'fruit_red', 'fruit_yellow'].includes(e.kind));
  assert.match(sim.begin(e.id, 'collect'), /줍는 중/);
  assert.match(sim.begin(e.id, 'collect'), /이미/, 'no duplicate action');
  const due = s.action.endMs;
  const messages = [];
  while (s.elapsedMs < due) messages.push(...sim.tick(0, 0));
  assert.deepEqual(messages.filter(m => m.includes('획득')).length, 1);
  assert.equal(s.action, null);
  assert.equal(s.events.filter(e => e.type === 'actionDone').length, 0);
  const item = { stone: 'stone', branch: 'branch', fruit_red: 'fruit_red', fruit_yellow: 'fruit_yellow' }[e.kind];
  assert.equal(s.bag[item], 1);
  for (let i = 0; i < 300; i++) sim.tick(0, 0);
  assert.equal(s.bag[item], 1, 'no repeat');
  w.cache.clear();
  assert.notEqual(sim.target()?.id, e.id);
  const state = JSON.parse(JSON.stringify(s));
  assert.ok(validState(state));
  assert.notEqual(new Simulation(new World(s.config.seed), state).target()?.id, e.id);
});
test('moving cancels the action: time spent stays spent, nothing gained; action resumes after save mid-way', () => {
  const w = new World('cancel'), s = newState(w), sim = new Simulation(w, s);
  const e = sim.target(), startBag = { ...s.bag };
  sim.begin(e.id, 'collect');
  for (let i = 0; i < 10; i++) sim.tick(0, 0);
  const spent = s.elapsedMs;
  const msgs = sim.tick(1, 0);
  assert.ok(msgs.includes('작업을 중단했다.'));
  assert.equal(s.action, null);
  assert.equal(s.events.filter(e => e.type === 'actionDone').length, 0);
  assert.ok(s.elapsedMs > spent, 'time not refunded');
  assert.deepEqual(s.bag, startBag);
  // Save mid-action, restore, finish.
  const w2 = new World('cancel2'), s2 = newState(w2), sim2 = new Simulation(w2, s2), t = sim2.target();
  sim2.begin(t.id, 'collect');
  for (let i = 0; i < 5; i++) sim2.tick(0, 0);
  const restored = JSON.parse(JSON.stringify(s2)), had = Object.values(s2.bag).reduce((a, b) => a + b, 0);
  assert.ok(validState(restored));
  const sim3 = new Simulation(new World('cancel2'), restored);
  while (restored.action) sim3.tick(0, 0);
  assert.equal(Object.values(restored.bag).reduce((a, b) => a + b, 0), had + 1);
});
test('event queue orders by time then sequence and returns only due events', () => {
  const q = [];
  schedule(q, { at: 50, seq: 3, type: 'actionDone' });
  schedule(q, { at: 10, seq: 2, type: 'actionDone' });
  schedule(q, { at: 50, seq: 1, type: 'actionDone' });
  assert.deepEqual(q.map(e => e.seq), [2, 1, 3]);
  assert.deepEqual(takeDue(q, 9), []);
  assert.deepEqual(takeDue(q, 50).map(e => e.seq), [2, 1, 3]);
  assert.equal(q.length, 0);
});
test('content definitions validate', () => assert.deepEqual(validateContent(), []));
test('fixed tick time and movement, no advancement without tick', () => {
  const w = new World('clock'), s = newState(w), sim = new Simulation(w, s);
  for (let i = 0; i < 30; i++) sim.tick(0, 0);
  assert.equal(s.elapsedMs, 72000, '1 real second = 72 game seconds at 20 min/day, exact integer');
  assert.equal(s.activeTicks, 30);
  const t = s.elapsedMs;
  sim.tick(NaN, 0);
  assert.equal(s.elapsedMs, t);
  const d = s.distance;
  for (let i = 0; i < 30; i++) sim.tick(1, 0);
  assert.ok(s.distance > d);
  assert.ok(s.distance - d <= 82.001);
});
test('collision against water/sea and the map edge', () => {
  const w = new World('collision'), s = newState(w);
  assert.ok(w.blocked(2, 2, {}));
  let p;
  for (let y = 0; y < SIZE && !p; y += 3) for (let x = 0; x < SIZE && !p; x += 3) if (w.terrain(x, y) === 'water' && w.terrain(x + 1, y) === 'water' && w.terrain(x, y + 1) === 'water') p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
  assert.ok(p);
  assert.ok(w.blocked(p.x, p.y, s.removed));
});
test('invalid snapshot rejection', () => {
  const s = newState(new World('save'));
  assert.ok(validState(s));
  assert.equal(validState({ ...s, elapsedMs: NaN }), false);
  assert.equal(validState({ ...s, elapsedMs: 1.5 }), false, 'integer game ms');
  assert.equal(validState({ ...s, activeTicks: -1 }), false);
  assert.equal(validState({ ...s, config: { ...s.config, startMinuteOfDay: 1440 } }), false);
  assert.equal(validState({ ...s, bag: { branch: -1 } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, generatorVersion: 1.5 } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, dayMinutes: 10 } }), false, 'unvalidated time mode');
  assert.equal(validState({ ...s, lifecycle: 'dead' }), false);
  assert.equal(validState({ ...s, action: { seq: 3, kind: 'collect', target: 'starter:0', startMs: 0, endMs: 10 }, nextSeq: 4 }), false, 'action without its event');
  assert.equal(validState({ ...s, events: [{ at: 5, seq: 3, type: 'actionDone' }, ...s.events], nextSeq: 4 }), false, 'orphan event');
  assert.equal(validState({ ...s, events: s.events.slice(1) }), false, 'waiting without its open event');
  assert.equal(validState({ ...s, config: undefined }), false);
});
test('explicit action target survives nearest-target changes and rejects out-of-range targets', () => {
  const w = new World('target-lock'), s = newState(w), sim = new Simulation(w, s);
  const a = { id: '1:1:branch', kind: 'branch', x: s.x + 18, y: s.y, radius: 0, variant: 0 };
  const b = { id: '1:2:fruit', kind: 'fruit', x: s.x + 38, y: s.y, radius: 0, variant: 0 };
  w.nearby = () => [a, b];
  assert.equal(sim.target().id, a.id);
  s.x += 35;
  assert.equal(sim.target().id, b.id);
  assert.equal(sim.targetById(a.id).id, a.id);
  s.x += 100;
  assert.match(sim.begin(b.id, 'collect'), /범위/);
  assert.equal(s.action, null);
});
test('malformed world deltas and inventory are rejected', () => {
  const s = newState(new World('malformed'));
  for (const bad of [[], { '1,2': [] }, { oops: { 'starter:0': true } }, { '1,2': { '1:2:tree': true } }]) assert.equal(validState({ ...s, removed: bad }), false, JSON.stringify(bad));
  for (const bad of [[], [1], { unknown: 1 }, { branch: 1.5 }, { fruit: 1 }]) assert.equal(validState({ ...s, bag: bad }), false, JSON.stringify(bad));
  assert.ok(validState({ ...s, removed: { '3,4': { 'starter:1': true, '50:70:fruit_red': true } }, bag: { fruit_red: 2 }, ages: { fruit_red: [0, 0] } }));
  // Perishable units carry one gathered-at time each (sorted, not in the future); items that keep carry none.
  for (const ages of [{}, { fruit_red: [0] }, { fruit_red: [5, 0] }, { fruit_red: [0, 1] }, { fruit_red: [0, 0], branch: [0] }]) assert.equal(validState({ ...s, bag: { fruit_red: 2, branch: 1 }, ages }), false, JSON.stringify(ages));
});
test('invalid collision coordinates cannot be entered', () => {
  const w = new World('bad-position');
  assert.equal(w.blocked(NaN, 20, {}), true);
  assert.equal(w.blocked(20, Infinity, {}), true);
});
