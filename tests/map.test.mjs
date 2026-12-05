// Explored map and viewpoints (GDD G08), tripping/sprain as the P1 basic injury (GDD G05).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState, gameMsPerStep } from '../dist/simulation/simulation.js';
import { CELLS, cellOf, explored, exploredCells, validMap, emptyMap } from '../dist/simulation/map.js';
import { TRIP, TREAT } from '../dist/content/content.js';
import { drain, speedFactor, symptoms, START } from '../dist/simulation/body.js';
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

test('tripping: only on rough ground while walking, fixed by the run RNG; sprain slows and heals', () => {
  const saved = { ...TRIP };
  try {
    TRIP.day = TRIP.dark = 1; // certain trip, to test the rule path (real odds are 0.1% / 0.5% per minute)
    const walk = (id, spot) => {
      const { s, sim } = run(id, 'run-trip');
      Object.assign(s, spot);
      const msgs = [];
      for (let i = 0; i < 60 && !s.body.sprain; i++) msgs.push(...sim.tick(i % 2 ? .3 : -.3, 0));
      return { s, msgs };
    };
    const spot = roughSpot(), a = walk('botanist', spot), b = walk('botanist', spot);
    assert.ok(a.msgs.includes('발을 헛디뎌 발목을 삐었다.'));
    assert.equal(a.s.body.sprain, TRIP.sprainMs);
    assert.equal(a.s.elapsedMs, b.s.elapsedMs, 'same run, same minute');
    // Standing still never trips.
    const { s, sim } = run('botanist', 'run-still');
    Object.assign(s, spot);
    for (let i = 0; i < 200; i++) sim.tick(0, 0);
    assert.equal(s.body.sprain, 0);
  } finally {
    Object.assign(TRIP, saved);
  }
  const sprained = { ...START, sprain: 10 * H };
  assert.ok(speedFactor(sprained) < speedFactor(START));
  assert.equal(drain(sprained, H, 'idle').sprain, 9 * H);
  assert.equal(drain(sprained, H, 'walk').sprain, 9.5 * H);
  assert.ok(symptoms(sprained).includes('발목이 아프다'));
});

test('first aid also shortens a sprain; the medic diagnoses it', () => {
  const { s, sim } = run('medic', 'run-ankle');
  s.bag = { first_aid_kit: 1 };
  s.body = { ...s.body, sprain: 10 * H };
  assert.match(sim.diagnosis(), /발목 염좌다/);
  sim.beginSelf('treat', '');
  while (s.action) sim.tick(0, 0);
  assert.ok(s.body.sprain < 10 * H * (1 - TREAT.base - 3 * TREAT.perLevel) && s.body.sprain > 0);
});
