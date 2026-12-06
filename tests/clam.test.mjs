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
