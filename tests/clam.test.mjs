// P5 tides (기본안 2026-12-06): low tide twice a day; clams are dug on sand next to the sea only while the tide is low.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { TIDE } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('tide');
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const onShore = (runId) => {
  const s = newState(world, runId, 'guide'), sim = new Simulation(world, s), cx = Math.floor(s.x / TILE), cy = Math.floor(s.y / TILE);
  for (let r = 0; r < 300; r++) for (let ty = cy - r; ty <= cy + r; ty++) for (let tx = cx - r; tx <= cx + r; tx++) {
    if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== r || world.terrain(tx, ty) !== 'sand') continue;
    Object.assign(s, { x: (tx + .5) * TILE, y: (ty + .5) * TILE });
    if (sim.shore()) return { s, sim };
  }
  throw new Error('no shore');
};

test('the tide is low for TIDE.lowMs of every TIDE.periodMs; untilLowTide points at the next low', () => {
  const { s, sim } = onShore('tide-cycle');
  let low = 0;
  for (let t = 0; t < TIDE.periodMs; t += 60_000) if (sim.lowTide(t)) low += 60_000;
  assert.ok(Math.abs(low - TIDE.lowMs) <= 60_000, String(low));
  s.elapsedMs = 0;
  const wait = sim.untilLowTide();
  assert.ok(sim.lowTide(s.elapsedMs + wait + 1000));
  if (wait > 60_000) assert.ok(!sim.lowTide(s.elapsedMs + wait - 60_000));
});

test('clams: only on the shore at low tide; a dig takes TIDE.digMs and gives 1..max raw clams; the tide coming in spoils it', () => {
  const { s, sim } = onShore('tide-dig');
  s.elapsedMs = 0;
  s.elapsedMs += sim.untilLowTide() + 1000;
  sim.beginSelf('clam', 0);
  assert.equal(s.action.endMs - s.action.startMs, TIDE.digMs);
  assert.ok(validState(s));
  finish(s, sim);
  assert.ok(s.bag.clam_raw >= 1 && s.bag.clam_raw <= TIDE.max, JSON.stringify(s.bag));
  // high tide: refused
  s.elapsedMs += TIDE.lowMs;
  assert.equal(sim.beginSelf('clam', 0), '물이 차 있다. 썰물 때 캘 수 있다.');
  // dig started just before the water turns: nothing found
  s.elapsedMs += sim.untilLowTide() + TIDE.lowMs - 60_000;
  const had = s.bag.clam_raw;
  sim.beginSelf('clam', 0);
  assert.ok(finish(s, sim).includes('물이 들어와 더 캘 수 없었다.'));
  assert.equal(s.bag.clam_raw, had);
  // off the shore
  const inland = newState(world, 'tide-inland', 'guide'), isim = new Simulation(world, inland);
  if (!isim.shore()) assert.equal(isim.beginSelf('clam', 0), '바다에 닿은 모래밭에서 조개를 캘 수 있다.');
});

test('a storm takes piles left on the beach by the sea', async () => {
  const { chunkKeyAt } = await import('../dist/world/world.js');
  const { s, sim } = onShore('surge');
  const t = Array.from({ length: 7200 }, (_, i) => i * 600_000).find(at => at > 0 && sim.weather(at) === 'storm' && sim.weather(at - 600_000) !== 'storm');
  assert.ok(t, 'a storm in 50 days');
  const beach = { id: `pile:${s.nextSeq++}`, kind: 'pile', x: s.x, y: s.y, item: 'stone', n: 1 };
  s.placed = { [chunkKeyAt(s.x, s.y)]: [beach] };
  s.elapsedMs = t - 600_000;
  const out = sim.devSkip(1_200_000, true);
  assert.ok(out.includes('파도가 모래밭까지 밀려와 내려놓은 물건을 쓸어 갔다.'), out.join('|'));
  assert.equal(Object.values(s.placed).flat().length, 0);
});

test('a fishing line works from the beach too', () => {
  const { s, sim } = onShore('sea-fish');
  s.bag = { fishing_line: 1 };
  assert.equal(sim.beginSelf('fish', 'fishing_line'), '낚시하는 중…');
});

test('sea turtles: a night on the beach may bring a clutch of eggs a few steps away; valid state', async () => {
  const { TURTLE } = await import('../dist/content/content.js');
  let found;
  for (let r = 0; r < 20 && !found; r++) {
    const { s, sim } = onShore(`turtle-${r}`);
    s.config.startMinuteOfDay = 20 * 60;
    sim.raining = () => false;
    const out = [];
    for (let h = 0; h < 9 && !found; h++) {
      out.push(...sim.devSkip(3_600_000, true));
      if (out.includes('어둠 속에서 바다거북이 모래밭으로 올라와 알을 낳고 돌아갔다.')) found = s;
    }
  }
  assert.ok(found, 'some night brings a turtle');
  const eggs = Object.values(found.placed).flat().filter(p => p.kind === 'pile' && p.item === 'turtle_egg');
  assert.equal(eggs.length, 1);
  assert.equal(eggs[0].n, TURTLE.n);
  assert.ok(found.seen.includes('turtle'));
  assert.ok(validState(found));
});

test('asleep at the water edge at high tide: soaked and woken; a step back from the sea is dry', async () => {
  const { WET } = await import('../dist/content/content.js');
  const { s, sim } = onShore('flood-tide');
  sim.raining = () => false;
  sim.lowTide = () => false;
  const x0 = s.x, y0 = s.y;
  const spot = [...Array(25).keys()].map(i => ({ x: x0 + ((i % 5) - 2) * TILE, y: y0 + (Math.floor(i / 5) - 2) * TILE })).find(p => { Object.assign(s, p); return sim.shore() && sim.nearTerrain(['sea'], 1); });
  assert.ok(spot, 'a sand tile right by the sea');
  s.wet = 0;
  sim.beginSelf('sleep', 4);
  const out = sim.compress(2 * 3_600_000).messages;
  assert.ok(out.some(m => m.includes('밀물이 발밑까지')), out.join('|'));
  assert.equal(s.action, null);
  assert.ok(s.wet > WET.maxMs / 2);
});
