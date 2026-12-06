// Explored map and viewpoints (GDD G08), tripping into an injury (GDD G05; injury rules in tests/injury.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState, gameMsPerStep } from '../dist/simulation/simulation.js';
import { CELLS, cellOf, explored, exploredCells, validMap, emptyMap } from '../dist/simulation/map.js';
import { TRIP, TREAT } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, world = new World('mapping');
const count = s => exploredCells(s.map).filter(Boolean).length;
const run = (id = 'guide', runId = 'run-m') => { const s = newState(world, runId, id); return { s, sim: new Simulation(world, s) }; };

test('map: start area revealed, walking reveals more, saved and validated', () => {
  const { s, sim } = run();
  assert.equal(count(s), 9);
  assert.ok(validMap(s.map) && validState(s));
  const c0 = cellOf(s.x, s.y);
  assert.ok(explored(s.map, c0.cx, c0.cy));
  for (let i = 0; i < 2000; i++) sim.tick(1, .3);
  assert.ok(count(s) > 9, `revealed ${count(s)}`);
  assert.ok(explored(s.map, cellOf(s.x, s.y).cx, cellOf(s.x, s.y).cy));
  const copy = JSON.parse(JSON.stringify(s));
  assert.ok(validState(copy));
  for (const bad of ['', 'abc', emptyMap().slice(1), emptyMap().replace('A', '!'), 42]) assert.equal(validState({ ...s, map: bad }), false, String(bad).slice(0, 10));
  assert.equal(exploredCells(emptyMap()).length, CELLS * CELLS);
});

test('viewpoint: inspecting from it maps the surroundings once', () => {
  const { s, sim } = run();
  const vp = world.pois.find(p => p.kind === 'viewpoint');
  assert.ok(vp, 'world has a viewpoint');
  Object.assign(s, { x: vp.x + TILE / 2, y: vp.y });
  const e = world.nearby(s.x, s.y, 64).find(x => x.id === vp.id);
  assert.equal(sim.begin(e.id, 'inspect'), '높은 곳에 올라 주변 지형을 살펴 지도에 그렸다.');
  const c = cellOf(vp.x, vp.y);
  assert.ok(explored(s.map, Math.min(CELLS - 1, c.cx + 5), c.cy) && explored(s.map, Math.max(0, c.cx - 5), c.cy));
  assert.match(sim.begin(e.id, 'inspect'), /이미 살펴본 곳이다/);
});

test('own position on the map needs a compass, terrain knowledge or navigation', () => {
  assert.equal(run('guide').sim.knowsPosition(), true);
  const b = run('botanist');
  b.s.bag = {};
  assert.equal(b.sim.knowsPosition(), false);
  b.s.bag = { compass: 1 };
  assert.equal(b.sim.knowsPosition(), true);
});

/** Walkable rough tile (mud/ridge/ford) near the start. */
function roughSpot() {
  const sx = Math.floor(world.start.x / TILE), sy = Math.floor(world.start.y / TILE);
  for (let r = 1; r < 300; r++) for (let dy = -r; dy <= r; dy++) for (const dx of [-r, r]) {
    const x = sx + dx, y = sy + dy, px = (x + .5) * TILE, py = (y + .5) * TILE;
    if (TRIP.terrains.includes(world.terrain(x, y)) && TRIP.terrains.includes(world.terrain(x + 1, y)) && TRIP.terrains.includes(world.terrain(x - 1, y)) && !world.blocked(px, py, {}) && !world.blocked(px + 8, py, {}) && !world.blocked(px - 8, py, {})) return { x: px, y: py };
  }
  throw Error('no rough ground');
}

test('tripping: only on rough ground while walking, fixed by the run RNG; the fall leaves an injury', () => {
  const saved = { ...TRIP };
  try {
    TRIP.day = TRIP.dark = 1; // certain trip, to test the rule path (real odds are 0.1% / 0.5% per minute)
    const walk = (id, spot) => {
      const { s, sim } = run(id, 'run-trip');
      Object.assign(s, spot);
      const msgs = [];
      for (let i = 0; i < 60 && !s.injuries.length; i++) msgs.push(...sim.tick(i % 2 ? .3 : -.3, 0));
      return { s, msgs };
    };
    const spot = roughSpot(), a = walk('botanist', spot), b = walk('botanist', spot);
    assert.equal(a.s.injuries.length, 1);
    assert.match(a.msgs.join(' '), /삐었다|멍이 들었다|베였다/);
    assert.deepEqual(a.s.injuries, b.s.injuries, 'same run, same fall');
    assert.equal(a.s.elapsedMs, b.s.elapsedMs, 'same run, same minute');
    assert.ok(validState(a.s));
    // Standing still never trips.
    const { s, sim } = run('botanist', 'run-still');
    Object.assign(s, spot);
    for (let i = 0; i < 200; i++) sim.tick(0, 0);
    assert.deepEqual(s.injuries, []);
  } finally {
    Object.assign(TRIP, saved);
  }
});

test('first aid stops bleeding and shortens injuries; the medic diagnoses them', () => {
  const { s, sim } = run('medic', 'run-ankle');
  s.bag = { first_aid_kit: 1 };
  s.injuries = [{ part: 'footL', kind: 'sprain', healMs: 10 * H, bleedMs: 0, dirtyMs: 0, infected: false }, { part: 'handR', kind: 'cut', healMs: 40 * H, bleedMs: H, dirtyMs: 0, infected: false }];
  assert.match(sim.diagnosis(), /왼발목 염좌/);
  assert.match(sim.diagnosis(), /오른손 베인 상처\(출혈 중\)/);
  sim.beginSelf('treat', '');
  while (s.action) sim.tick(0, 0);
  const ankle = s.injuries.find(i => i.part === 'footL');
  assert.ok(ankle.healMs < 10 * H * (1 - TREAT.base - 3 * TREAT.perLevel) && ankle.healMs > 0);
  assert.ok(s.injuries.every(i => i.bleedMs === 0));
});

test('map marks: own facilities always; the expedition camp only once its spot is explored or searched', async () => {
  const { reveal, cellOf: cell } = await import('../dist/simulation/map.js');
  const w = new World('marks'), s = newState(w, 'marks-1'), sim = new Simulation(w, s);
  assert.deepEqual(sim.mapMarks(), []);
  s.placed = { [chunkKeyAt(s.x, s.y)]: [{ id: `bed:${s.nextSeq++}`, kind: 'bed', x: s.x, y: s.y }, { id: `pile:${s.nextSeq++}`, kind: 'pile', x: s.x, y: s.y, item: 'stone', n: 1 }] };
  assert.deepEqual(sim.mapMarks(), [{ x: s.x, y: s.y, kind: 'facility' }]);
  const camp = w.baseCamp;
  assert.ok(camp);
  const c = cell(camp.x, camp.y);
  s.map = reveal(s.map, c.cx, c.cy, 0);
  assert.ok(sim.mapMarks().some(m => m.kind === 'basecamp' && m.x === camp.x));
});
