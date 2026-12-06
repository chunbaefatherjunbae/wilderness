// P3 another survivor (minimal model): an injured expedition mate, fixed by the seed; tend them or find them too late.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { MATE } from '../dist/content/content.js';
import { exploredCells } from '../dist/simulation/map.js';
const explored = map => exploredCells(map).filter(Boolean).length;
import { validState } from '../dist/storage/schema.js';

const world = new World('mate');
const run = (runId = 'm') => { const s = newState(world, runId); s.bag = {}; s.worn = {}; return { s, sim: new Simulation(world, s) }; };

test('the mate lies at a reachable spot fixed by the seed, MATE.min..maxTiles from the start; a groan is heard once nearby', () => {
  const { s, sim } = run();
  const m = sim.mateSpot();
  assert.ok(m);
  assert.deepEqual(run('other').sim.mateSpot(), m, 'same world, same spot');
  const d = Math.hypot(m.x - world.start.x, m.y - world.start.y) / TILE;
  assert.ok(d >= MATE.minTiles - 1 && d <= MATE.maxTiles + 1, `${d} tiles`);
  assert.ok(world.reachable(Math.floor(m.x / TILE), Math.floor(m.y / TILE)));
  Object.assign(s, { x: m.x + 10, y: m.y });
  const heard = []; for (let i = 0; i < 200; i++) heard.push(...sim.tick(i % 2 ? .06 : -.06, 0));
  assert.equal(heard.filter(x => x.includes('신음')).length, 1);
  assert.equal(s.mate, 'heard');
  assert.ok(validState(s));
});

test('tending needs a bandage or a kit, uses one, maps the area and shares supplies', () => {
  const { s, sim } = run('aid');
  const m = sim.mateSpot();
  Object.assign(s, { x: m.x + 10, y: m.y });
  const e = sim.target();
  assert.equal(e?.id, 'mate');
  assert.equal(sim.primary(e), 'inspect');
  assert.match(sim.begin('mate', 'aid'), /붕대나 응급처치 키트/);
  s.bag = { bandage: 2 };
  assert.equal(sim.primary(e), 'aid');
  const before = explored(s.map);
  sim.begin('mate', 'aid');
  const out = []; while (s.action) out.push(...sim.compress(1e9).messages, ...sim.tick(0, 0));
  assert.equal(s.mate, 'helped');
  assert.equal(s.bag.bandage, 1);
  assert.equal(s.bag.matches, 4);
  assert.ok(explored(s.map) > before);
  assert.ok(out.some(x => x.includes('동료의 상처를 돌봤다')));
  assert.equal(sim.primary(e), 'inspect');
  assert.ok(validState(s));
});

test('unfound for MATE.lastsMs the mate dies; their belongings can be taken once', () => {
  const { s, sim } = run('late');
  sim.devSkip(MATE.lastsMs + 60_000, true);
  assert.equal(s.mate, 'dead');
  const m = sim.mateSpot();
  Object.assign(s, { x: m.x + 10, y: m.y });
  s.config.startMinuteOfDay = 12 * 60 - Math.floor(s.elapsedMs / 60_000) % 1440; // daylight: in reach
  const e = sim.target();
  assert.equal(sim.primary(e), 'search');
  sim.begin('mate', 'search');
  while (s.action) sim.tick(0, 0);
  assert.equal(s.mate, 'looted');
  assert.deepEqual(s.bag, { bottle: 1, bandage: 1, matches: 3 });
  assert.equal(sim.primary(e), 'inspect');
  assert.ok(validState(s));
});

test('a tended mate follows the explorer, stops short, catches up when stuck far behind; saved and validated', async () => {
  const { validState } = await import('../dist/storage/schema.js');
  const { TILE } = await import('../dist/world/world.js');
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const { World } = await import('../dist/world/world.js');
  const w = new World('follow'), s = newState(w, 'follow-1', 'medic'), sim = new Simulation(w, s);
  const m = sim.mateSpot();
  s.mate = 'helped'; s.mateAt = { ...m };
  s.x = m.x + 6 * TILE; s.y = m.y;
  s.body = { ...s.body, water: 60 * 3_600_000, energy: 200 * 3_600_000, fatigue: 0 };
  const before = Math.hypot(s.x - s.mateAt.x, s.y - s.mateAt.y);
  for (let i = 0; i < 90; i++) sim.tick(0, 0);
  const after = Math.hypot(s.x - s.mateAt.x, s.y - s.mateAt.y);
  assert.ok(after < before, `${before} -> ${after}`);
  assert.ok(after >= 1.5 * TILE - 1);
  assert.deepEqual(sim.mateSpot(), s.mateAt);
  assert.ok(validState(JSON.parse(JSON.stringify(s))));
  assert.equal(validState({ ...s, mateAt: { x: -5, y: 0 } }), false);
});

test('a following mate is never the action target', async () => {
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const { World, TILE } = await import('../dist/world/world.js');
  const w = new World('follow'), s = newState(w, 'follow-2', 'medic'), sim = new Simulation(w, s);
  const m = sim.mateSpot();
  s.x = m.x + TILE; s.y = m.y;
  s.mate = 'helped'; s.mateAt = { ...m };
  assert.notEqual(sim.target()?.id, 'mate');
});

test('the mate beside you shares the load (comfort only), not when far behind', async () => {
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const { World, TILE } = await import('../dist/world/world.js');
  const { MATE } = await import('../dist/content/content.js');
  const w = new World('follow'), s = newState(w, 'follow-3', 'medic'), sim = new Simulation(w, s);
  const base = sim.limits();
  s.mate = 'helped'; s.mateAt = { x: s.x + TILE, y: s.y };
  assert.equal(sim.limits().comfortG, base.comfortG + MATE.shareG);
  assert.equal(sim.limits().maxG, base.maxG);
  s.mateAt = { x: s.x + 20 * TILE, y: s.y };
  assert.equal(sim.limits().comfortG, base.comfortG);
});

test('crows circle over the dead mate in daylight: seen once from MATE.crowTiles, with a direction; never at night', () => {
  const { s, sim } = run('crows');
  sim.devSkip(MATE.lastsMs + 60_000, true);
  assert.equal(s.mate, 'dead');
  const m = sim.mateSpot();
  Object.assign(s, { x: m.x + (MATE.crowTiles - 2) * TILE, y: m.y });
  s.config.startMinuteOfDay = (22 * 60 - Math.floor(s.elapsedMs / 60_000) % 1440 + 1440) % 1440; // night
  const night = []; for (let i = 0; i < 200; i++) night.push(...sim.tick(0, i % 2 ? .06 : -.06));
  assert.ok(!night.some(x => x.includes('까마귀')));
  s.config.startMinuteOfDay = (12 * 60 - Math.floor(s.elapsedMs / 60_000) % 1440 + 1440) % 1440;
  const day = []; for (let i = 0; i < 400; i++) day.push(...sim.tick(0, i % 2 ? .06 : -.06));
  assert.deepEqual(day.filter(x => x.includes('까마귀')), ['서쪽 하늘에 까마귀 떼가 맴돈다. 무언가 쓰러져 있는 것 같다.']);
  assert.ok(s.seen.includes('crow'));
  assert.ok(validState(s));
});
